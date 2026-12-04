const puppeteer = require('puppeteer');
const cheerio = require('cheerio');
const EventEmitter = require('events');
const path = require('path');
const fs = require('fs');

const storagePath = fs.existsSync(path.join(__dirname, 'storage.js')) 
    ? path.join(__dirname, 'storage.js') 
    : path.join(__dirname, '..', 'storage.js');
let storage = null;
try { storage = require(storagePath); } catch(e) {}

class AwardedTendersCrawler extends EventEmitter {
    constructor() {
        super();
        this.isRunning = false;
        this.shouldStop = false;
        this.cookies = '';
        this.csrfToken = '';
        this.browser = null;
        this.page = null;
        this.stats = {
            pagesCrawled: 0,
            tendersFound: 0,
            tendersEnriched: 0,
            errors: 0,
            status: 'idle'
        };
    }

    // Helper sleep
    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    // Format currency to Indian Lakhs / Crores string
    formatINR(value) {
        if (!value || isNaN(value)) return 'N/A';
        const num = parseFloat(value);
        return '₹ ' + num.toLocaleString('en-IN', { maximumFractionDigits: 2 });
    }

    // Step 1: Initialize session, cookies & CSRF token via headless Chrome
    async initSession() {
        try {
            this.stats.status = 'Initializing session via Chrome...';
            this.emit('status', this.stats);

            if (this.browser) {
                try { await this.browser.close(); } catch(e) {}
                this.browser = null;
                this.page = null;
            }

            this.browser = await puppeteer.launch({
                headless: 'new',
                args: [
                    '--no-sandbox',
                    '--disable-setuid-sandbox',
                    '--disable-dev-shm-usage',
                    '--disable-gpu',
                    '--single-process'
                ]
            });

            this.page = await this.browser.newPage();
            await this.page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36');
            
            // Navigate to GeM all-bids page with networkidle2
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
            } catch(e) {
                return { error: e.message };
            }
        }, this.csrfToken, page, searchKeyword);

        if (result.error) {
            this.csrfToken = ''; // Mark token stale so next try re-initializes
            throw new Error(result.error);
        }

        this.stats.pagesCrawled++;
        this.emit('stats', this.stats);
        return result;
    }

    // Step 3: Fetch Deep Result View for an individual awarded bid (Winning bidder, price, address)
    async fetchBidDeepDetails(b_id, isSinglePacket = false) {
        if (!this.page || this.page.isClosed()) return null;

        const endpoints = isSinglePacket 
            ? ['getSinglePacketResultView', 'getBidResultView'] 
            : ['getBidResultView', 'getSinglePacketResultView'];

        for (const viewEndpoint of endpoints) {
            try {
                const html = await this.page.evaluate(async (id, ep) => {
                    const url = `https://bidplus.gem.gov.in/bidding/bid/${ep}/${id}`;
                    try {
                        const res = await fetch(url);
                        if (!res.ok) return null;
                        return await res.text();
                    } catch(e) {
                        return null;
                    }
                }, b_id, viewEndpoint);

                if (!html || html.length < 200) continue;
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

                // Extract Buyer details & Address
                $('.col-block').each((i, el) => {
                    const text = $(el).text();
                    if (text.includes('Ministry:')) {
                        ministry = $(el).find('span').last().text().trim() || ministry;
                    }
                    if (text.includes('Department:')) {
                        department = $(el).find('span').last().text().trim() || department;
                    }
                    if (text.includes('Organisation:')) {
                        organization = $(el).find('span').last().text().trim() || organization;
                    }
                    if (text.includes('Office:')) {
                        office = $(el).find('span').last().text().trim() || office;
                    }
                    if (text.includes('Address:')) {
                        buyerAddress = $(el).find('p:contains("Address:") span').text().trim() || buyerAddress;
                    }
                    if (text.includes('Name:')) {
                        buyerName = $(el).find('p:contains("Name:") span').text().trim() || buyerName;
                    }
                });

                // Extract Financial Evaluation Table (Winning Seller, Value & Rank)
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

                // Fallback table extraction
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
            } catch (err) {
                continue;
            }
        }
        return null;
    }

    // Step 4: Continuous Crawl Loop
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

                this.stats.status = `Fetching Page ${page}...`;
                this.emit('status', this.stats);

                const { totalFound, docs } = await this.fetchAwardedBidsPage(page, searchKeyword);
                this.stats.pagesCrawled++;
                this.stats.tendersFound += docs.length;

                console.log(`[Crawler] Page ${page}: Found ${docs.length} bids (Total Available in India: ${totalFound})`);

                const enrichedBatch = [];

                for (let i = 0; i < docs.length; i++) {
                    if (this.shouldStop) break;

                    const doc = docs[i];
                    const b_id = doc.b_id ? doc.b_id[0] : doc.id;
                    const bid_no = doc.b_bid_number ? doc.b_bid_number[0] : `GEM/${b_id}`;
                    const category = doc.b_category_name ? doc.b_category_name[0] : (doc.bd_category_name ? doc.bd_category_name[0] : 'General');
                    const isSinglePacket = doc.ba_is_single_packet === 1 || 
                        (Array.isArray(doc.ba_is_single_packet) && doc.ba_is_single_packet[0] == 1) || 
                        doc.ba_is_single_packet === '1';

                    this.stats.status = `Extracting Winner & Value for ${bid_no} (${i + 1}/${docs.length})...`;
                    this.emit('status', this.stats);

                    const deep = await this.fetchBidDeepDetails(b_id, isSinglePacket);

                    const tenderRecord = {
                        tender_id: bid_no,
                        internal_id: String(b_id),
                        title: category,
                        category: category,
                        ministry: (deep && deep.ministry) || (doc.ba_official_details_minName ? doc.ba_official_details_minName[0] : 'Government of India'),
                        department: (deep && deep.department) || (doc.ba_official_details_deptName ? doc.ba_official_details_deptName[0] : ''),
                        organization: (deep && deep.organization) || '',
                        buyer_name: (deep && deep.buyerName) || (doc['b.b_created_by'] ? doc['b.b_created_by'][0] : ''),
                        buyer_address: (deep && deep.buyerAddress) || '',
                        awarded_person_name: (deep && deep.winnerName) || 'Not Available',
                        awarded_value: (deep && deep.awardedValue) || 0,
                        awarded_value_formatted: (deep && deep.awardedValueFormatted) || 'N/A',
                        rank: (deep && deep.rank) || 'L1',
                        total_quantity: doc.b_total_quantity ? doc.b_total_quantity[0] : 1,
                        award_date: doc.final_end_date_sort ? doc.final_end_date_sort[0] : new Date().toISOString(),
                        bidders: (deep && deep.allBidders) || [],
                        source: 'Government e-Marketplace (GeM)',
                        created_at: new Date().toISOString()
                    };

                    enrichedBatch.push(tenderRecord);
                    this.stats.tendersEnriched++;
                    this.emit('tender', tenderRecord);

                    await this.sleep(delayMs);
                }

                if (storage && storage.upsertBatch) {
                    storage.upsertBatch(enrichedBatch);
                }
                console.log(`[Crawler] Saved page ${page} (${enrichedBatch.length} tenders) to storage.`);
            }

            this.stats.status = 'Completed';
        } catch (err) {
            console.error('[Crawler] Crawl error:', err.message);
            this.stats.errors++;
            this.stats.status = `Error: ${err.message}`;
        } finally {
            this.isRunning = false;
            this.emit('status', this.stats);
            console.log('[Crawler] Batch run ended.');
        }
    }

    async close() {
        if (this.browser) {
            try { await this.browser.close(); } catch(e) {}
            this.browser = null;
            this.page = null;
        }
    }

    stop() {
        this.shouldStop = true;
        this.stats.status = 'Stopping...';
        this.emit('status', this.stats);
    }
}

// Singleton instance
const crawlerInstance = new AwardedTendersCrawler();
module.exports = crawlerInstance;
