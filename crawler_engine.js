const puppeteer = require('puppeteer');
const cheerio = require('cheerio');
const EventEmitter = require('events');
const path = require('path');
const fs = require('fs');

const storagePath = fs.existsSync(path.join(__dirname, 'storage.js'))
    ? path.join(__dirname, 'storage.js')
    : path.join(__dirname, '..', 'storage.js');
let storage = null;
try { storage = require(storagePath); } catch (e) {}

class AwardedTendersCrawler extends EventEmitter {
    constructor() {
        super();
        this.isRunning = false;
        this.shouldStop = false;
        this.cookies = '';
        this.csrfToken = '';
        this.browser = null;
        this.page = null;
        this.profileDir = null;
        this.stats = {
            pagesCrawled: 0,
            tendersFound: 0,
            tendersEnriched: 0,
            errors: 0,
            status: 'idle'
        };
    }

    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    formatINR(value) {
        if (!value || isNaN(value)) return 'N/A';
        const num = parseFloat(value);
        return '₹ ' + num.toLocaleString('en-IN', { maximumFractionDigits: 2 });
    }

    async cleanupBrowser() {
        if (this.browser) {
            try { await this.browser.close(); } catch (e) {}
            this.browser = null;
            this.page = null;
        }
        if (this.profileDir && process.platform === 'linux') {
            try { fs.rmSync(this.profileDir, { recursive: true, force: true }); } catch (e) {}
            this.profileDir = null;
        }
    }

    // Step 1: Initialize clean session, cookies & CSRF token via headless Chrome (zero /tmp leaks)
    async initSession() {
        try {
            this.stats.status = 'Initializing session via Chrome...';
            this.emit('status', this.stats);

            await this.cleanupBrowser();

            if (process.platform === 'linux') {
                this.profileDir = path.join('/tmp', `gem_awarded_prof_${process.pid}_${Date.now()}`);
            }

            this.browser = await puppeteer.launch({
                headless: 'new',
                executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined),
                ...(this.profileDir ? { userDataDir: this.profileDir } : {}),
                args: [
                    '--no-sandbox',
                    '--disable-setuid-sandbox',
                    '--disable-dev-shm-usage',
                    '--disable-gpu'
                ]
            });

            this.page = await this.browser.newPage();
            await this.page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36');

            await this.page.goto('https://bidplus.gem.gov.in/all-bids', { waitUntil: 'networkidle2', timeout: 40000 });

            const cookies = await this.page.cookies();
            const cookieMap = {};
            cookies.forEach(c => cookieMap[c.name] = c.value);
            this.cookies = cookies.map(c => `${c.name}=${c.value}`).join('; ');
            this.csrfToken = cookieMap['csrf_gem_cookie'] || '';

            if (!this.csrfToken) {
                this.csrfToken = await this.page.evaluate(() => {
                    const m = document.documentElement.innerHTML.match(/csrf_bd_gem_nk\s*[:=]\s*["']([a-f0-9]+)["']/i);
                    return m ? m[1] : '';
                });
            }

            console.log(`[Crawler] Session initialized. CSRF: ${this.csrfToken ? 'OK (' + this.csrfToken.slice(0, 8) + '...)' : 'MISSING'}`);
            return !!this.csrfToken;
        } catch (err) {
            console.error('[Crawler] Init session error:', err.message);
            this.stats.errors++;
            await this.cleanupBrowser();
            return false;
        }
    }

    // Step 2: Fetch list of awarded bids for a given page number and optional keyword
    async fetchAwardedBidsPage(page = 1, searchKeyword = '') {
        if (!this.csrfToken || !this.page || this.page.isClosed()) {
            const ok = await this.initSession();
            if (!ok) throw new Error('Failed to obtain CSRF session token');
        }

        const result = await this.page.evaluate(async (token, pageNum, keyword) => {
            const payload = {
                page: pageNum,
                param: {
                    searchBid: keyword || '',
                    searchType: 'fullText'
                },
                filter: {
                    bidStatusType: 'bidrastatus',
                    byStatus: 'bid_awarded',
                    byType: 'all',
                    highBidValue: '',
                    byEndDate: { from: '', to: '' },
                    sort: 'Bid-End-Date-Latest'
                }
            };

            const formBody = new URLSearchParams();
            formBody.append('payload', JSON.stringify(payload));
            formBody.append('csrf_bd_gem_nk', token);

            try {
                const res = await fetch('https://bidplus.gem.gov.in/all-bids-data', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                        'X-Requested-With': 'XMLHttpRequest'
                    },
                    body: formBody.toString()
                });

                if (!res.ok) {
                    return { error: `HTTP error ${res.status}: ${res.statusText}` };
                }

                const json = await res.json();
                if (json.code !== 200 || !json.response || !json.response.response) {
                    return { error: `Invalid response structure: ${JSON.stringify(json).slice(0, 200)}` };
                }

                return {
                    totalFound: json.response.response.numFound || 0,
                    docs: json.response.response.docs || []
                };
            } catch (e) {
                return { error: e.message };
            }
        }, this.csrfToken, page, searchKeyword);

        if (result.error) {
            this.csrfToken = '';
            throw new Error(result.error);
        }

        this.stats.pagesCrawled++;
        this.emit('stats', this.stats);
        return result;
    }

    // Helper: parse GeM Bid Result HTML cleanly
    parseBidResultHtml(html) {
        const $ = cheerio.load(html);

        let winnerName = 'Not Available';
        let awardedValue = 0;
        let rank = 'L1';
        let buyerName = '';
        let buyerAddress = '';
        let ministry = '';
        let department = '';
        let organization = '';
        let office = '';
        const allBidders = [];

        $('.col-block').each((i, el) => {
            const text = $(el).text();
            if (text.includes('Ministry:')) ministry = $(el).find('span').last().text().trim() || ministry;
            if (text.includes('Department:')) department = $(el).find('span').last().text().trim() || department;
            if (text.includes('Organisation:')) organization = $(el).find('span').last().text().trim() || organization;
            if (text.includes('Office:')) office = $(el).find('span').last().text().trim() || office;
            if (text.includes('Address:')) buyerAddress = $(el).find('p:contains("Address:") span').text().trim() || buyerAddress;
            if (text.includes('Name:')) buyerName = $(el).find('p:contains("Name:") span').text().trim() || buyerName;
        });

        const finTable = $('#collapseThree table, table:has(th:contains("Total Price")), table:has(th:contains("Price")), table:has(th:contains("L1"))').first();
        if (finTable.length) {
            finTable.find('tbody tr').each((i, tr) => {
                const tds = $(tr).find('td');
                if (tds.length >= 3) {
                    const sellerText = $(tds[1]).find('span').first().text().trim() || $(tds[1]).text().trim();
                    const offeredItem = tds.length >= 4 ? $(tds[2]).text().trim() : 'Awarded Scope';
                    const priceTd = tds.length >= 4 ? $(tds[3]) : $(tds[2]);
                    const priceText = priceTd.find('.bid_price').text().trim() || priceTd.text().trim();
                    const cleanPrice = parseFloat(priceText.replace(/[^0-9.]/g, '')) || 0;
                    const rankTd = tds.length >= 5 ? $(tds[4]).text().trim() : '';
                    const bidderRank = rankTd || (i === 0 ? 'L1' : `L${i + 1}`);

                    if (sellerText && sellerText.length > 2) {
                        allBidders.push({
                            rank: bidderRank,
                            name: sellerText,
                            offered_item: offeredItem,
                            price: cleanPrice,
                            price_formatted: cleanPrice > 0 ? this.formatINR(cleanPrice) : 'Evaluated Responsive'
                        });

                        if (i === 0 || bidderRank.toUpperCase() === 'L1') {
                            winnerName = sellerText;
                            awardedValue = cleanPrice;
                            rank = bidderRank;
                        }
                    }
                }
            });
        }

        if (allBidders.length === 0 || winnerName === 'Not Available') {
            const altTables = $('#collapseTwo table, #collapseFour table, table:has(th:contains("Seller Name")), table:has(th:contains("Bidder"))');
            altTables.each((tIdx, tbl) => {
                if (allBidders.length > 0) return;
                $(tbl).find('tbody tr').each((i, tr) => {
                    const tds = $(tr).find('td');
                    if (tds.length >= 2) {
                        const seller = $(tds[0]).text().trim() || $(tds[1]).text().trim();
                        if (seller && seller.length > 3 && !seller.toLowerCase().includes('participat') && !seller.toLowerCase().includes('status')) {
                            allBidders.push({
                                rank: i === 0 ? 'L1' : `L${i + 1}`,
                                name: seller,
                                offered_item: 'Evaluated Bidder',
                                price: 0,
                                price_formatted: 'Evaluated Responsive'
                            });
                            if (i === 0 && winnerName === 'Not Available') {
                                winnerName = seller;
                            }
                        }
                    }
                });
            });
        }

        return {
            winnerName,
            awardedValue,
            awardedValueFormatted: awardedValue > 0 ? this.formatINR(awardedValue) : 'Evaluated Responsive',
            rank,
            buyerName,
            buyerAddress,
            ministry,
            department,
            organization,
            office,
            allBidders
        };
    }

    // Step 3: Fetch Deep Result View with automatic clean session recovery on Failed to fetch
    // Returns valid parsed object if real GeM result HTML loaded, or null if fetch failed (NEVER saves fake ₹ 0!)
    async fetchBidDeepDetails(b_id, isSinglePacket = false) {
        if (!this.page || this.page.isClosed()) {
            const ok = await this.initSession();
            if (!ok) return null;
        }

        const endpoints = isSinglePacket
            ? ['getSinglePacketResultView', 'getBidResultView']
            : ['getBidResultView', 'getSinglePacketResultView'];

        const fetchHtmlOnce = async (id, ep) => {
            return this.page.evaluate(async (bidId, endpoint) => {
                const url = `https://bidplus.gem.gov.in/bidding/bid/${endpoint}/${bidId}`;
                try {
                    const res = await fetch(url);
                    if (res.status === 403 || res.status === 429 || res.status === 503) {
                        return { rateLimited: true, status: res.status };
                    }
                    if (!res.ok) return { ok: false, status: res.status };
                    const text = await res.text();
                    // Verify real GeM Bidding result HTML (not an empty stub or JS-only challenge)
                    const isRealHtml = text.length > 1000 && (/GeM\s*\|\s*Bidding/i.test(text) || /col-block/i.test(text) || /<table/i.test(text));
                    if (!isRealHtml) return { ok: false, transient: true, reason: 'non_result_html' };
                    return { ok: true, html: text };
                } catch (e) {
                    return { ok: false, transient: true, reason: e.message };
                }
            }, id, ep);
        };

        let refreshedThisBid = false;
        for (const viewEndpoint of endpoints) {
            try {
                let res = await fetchHtmlOnce(b_id, viewEndpoint);

                if (res && res.rateLimited) {
                    throw new Error(`HTTP error ${res.status}: Rate limited on deep result`);
                }

                // If session dropped (Failed to fetch / non-HTML stub), refresh clean session ONCE and retry!
                if (res && !res.ok && res.transient && !refreshedThisBid) {
                    refreshedThisBid = true;
                    await this.sleep(1500);
                    const ok = await this.initSession();
                    if (!ok) return null;
                    res = await fetchHtmlOnce(b_id, viewEndpoint);
                    if (res && res.rateLimited) {
                        throw new Error(`HTTP error ${res.status}: Rate limited on deep result`);
                    }
                }

                if (!res || !res.ok || !res.html) continue;

                const parsed = this.parseBidResultHtml(res.html);
                // If we got winner/value/bidders OR valid GeM metadata (genuinely sealed/RA bid on GeM), return it!
                if (parsed.awardedValue > 0 || parsed.winnerName !== 'Not Available' || parsed.ministry || parsed.department || parsed.buyerName) {
                    return parsed;
                }
            } catch (err) {
                if (/403|429|503/.test(String(err.message || ''))) throw err;
                continue;
            }
        }
        return null;
    }

    async crawlBatch({ maxPages = 5, searchKeyword = '', delayMs = 500 } = {}) {
        if (this.isRunning) return;
        this.isRunning = true;
        this.shouldStop = false;

        try {
            console.log(`[Crawler] Starting crawl for keyword: "${searchKeyword || 'ALL'}" (Max Pages: ${maxPages})`);
            const sessionOk = await this.initSession();
            if (!sessionOk) throw new Error('Session initialization failed');

            for (let page = 1; page <= maxPages; page++) {
                if (this.shouldStop) break;
                const { totalFound, docs } = await this.fetchAwardedBidsPage(page, searchKeyword);
                this.stats.pagesCrawled++;
                this.stats.tendersFound += docs.length;

                const enrichedBatch = [];
                for (let i = 0; i < docs.length; i++) {
                    if (this.shouldStop) break;
                    const doc = docs[i];
                    const b_id = doc.b_id ? doc.b_id[0] : doc.id;
                    const bid_no = doc.b_bid_number ? doc.b_bid_number[0] : `GEM/${b_id}`;
                    const category = doc.b_category_name ? doc.b_category_name[0] : (doc.bd_category_name ? doc.bd_category_name[0] : 'General');
                    const isSinglePacket = doc.ba_is_single_packet === 1 || (Array.isArray(doc.ba_is_single_packet) && doc.ba_is_single_packet[0] == 1) || doc.ba_is_single_packet === '1';

                    const deep = await this.fetchBidDeepDetails(b_id, isSinglePacket);
                    if (!deep) continue;

                    const tenderRecord = {
                        tender_id: bid_no,
                        internal_id: String(b_id),
                        title: category,
                        category: category,
                        ministry: deep.ministry || (doc.ba_official_details_minName ? doc.ba_official_details_minName[0] : 'Government of India'),
                        department: deep.department || (doc.ba_official_details_deptName ? doc.ba_official_details_deptName[0] : ''),
                        organization: deep.organization || '',
                        buyer_name: deep.buyerName || (doc['b.b_created_by'] ? doc['b.b_created_by'][0] : ''),
                        buyer_address: deep.buyerAddress || '',
                        awarded_person_name: deep.winnerName || 'Not Available',
                        awarded_value: deep.awardedValue || 0,
                        awarded_value_formatted: deep.awardedValueFormatted || 'N/A',
                        rank: deep.rank || 'L1',
                        total_quantity: doc.b_total_quantity ? doc.b_total_quantity[0] : 1,
                        award_date: doc.final_end_date_sort ? doc.final_end_date_sort[0] : new Date().toISOString(),
                        bidders: deep.allBidders || [],
                        source: 'Government e-Marketplace (GeM)',
                        created_at: new Date().toISOString()
                    };

                    enrichedBatch.push(tenderRecord);
                    this.stats.tendersEnriched++;
                    this.emit('tender', tenderRecord);
                    await this.sleep(delayMs);
                }

                if (storage && storage.upsertBatch && enrichedBatch.length > 0) {
                    storage.upsertBatch(enrichedBatch);
                }
            }

            this.stats.status = 'Completed';
        } catch (err) {
            console.error('[Crawler] Crawl error:', err.message);
            this.stats.errors++;
            this.stats.status = `Error: ${err.message}`;
        } finally {
            this.isRunning = false;
            this.emit('status', this.stats);
        }
    }

    async close() {
        await this.cleanupBrowser();
    }

    stop() {
        this.shouldStop = true;
        this.stats.status = 'Stopping...';
        this.emit('status', this.stats);
    }
}

const crawlerInstance = new AwardedTendersCrawler();
module.exports = crawlerInstance;
