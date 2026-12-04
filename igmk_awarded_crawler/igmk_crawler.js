const EventEmitter = require('events');
const cheerio = require('cheerio');
const storage = require('./igmk_storage');
const UNITS = require('./spmcil_units');

const HUMAN_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9,hi;q=0.8',
    'Cache-Control': 'max-age=0',
    'Sec-Ch-Ua': '"Chromium";v="128", "Not;A=Brand";v="24", "Google Chrome";v="128"',
    'Sec-Ch-Ua-Mobile': '?0',
    'Sec-Ch-Ua-Platform': '"Windows"',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'same-origin',
    'Sec-Fetch-User': '?1',
    'Upgrade-Insecure-Requests': '1'
};

function humanDelay(minMs = 400, maxMs = 900) {
    const ms = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
    return new Promise(resolve => setTimeout(resolve, ms));
}

class SPMCILAwardedCrawler extends EventEmitter {
    constructor() {
        super();
        this.isRunning = false;
        this.stats = {
            totalDiscovered: 0,
            alreadyCached: 0,
            crawled: 0,
            errors: 0,
            currentTender: '',
            currentUnit: ''
        };
    }

    async fetchWithRetry(url, options = {}, maxRetries = 3) {
        let attempt = 0;
        while (attempt < maxRetries) {
            try {
                const res = await fetch(url, {
                    ...options,
                    headers: { ...HUMAN_HEADERS, ...(options.headers || {}) }
                });
                if (res.ok) return await res.text();
                throw new Error(`HTTP ${res.status}: ${res.statusText}`);
            } catch (err) {
                attempt++;
                console.warn(`[SPMCIL] Request error (${attempt}/${maxRetries}) for ${url}: ${err.message}`);
                if (attempt >= maxRetries) throw err;
                await humanDelay(1500 * attempt, 2500 * attempt);
            }
        }
    }

    async crawlListing(unitKey = 'igmk') {
        const unit = UNITS[unitKey] || UNITS.igmk;
        const pageUrl = `${unit.baseUrl}/en/awarded-tenders/`;
        this.emit('status', { message: `Fetching ${unit.name} master directory...`, unit: unitKey });
        
        const html = await this.fetchWithRetry(pageUrl);
        const $ = cheerio.load(html);

        const list = [];
        const rows = $('table tr');

        rows.each((i, row) => {
            if (i === 0) return; // Skip header
            const tds = $(row).find('td');
            if (tds.length >= 6) {
                const tenderNo = $(tds[0]).text().replace(/\s+/g, ' ').trim();
                const subject = $(tds[1]).text().replace(/\s+/g, ' ').trim();
                const unitName = $(tds[2]).text().replace(/\s+/g, ' ').trim() || unit.name;
                const pubDate = $(tds[3]).text().trim();
                const awardDate = $(tds[4]).text().trim();
                const awardUploadDate = $(tds[5]).text().trim();
                const viewLink = $(row).find('a[href*="/awarded-tender/"], a.posts-table-button').attr('href') || $(row).find('a').attr('href');

                if (tenderNo) {
                    list.push({
                        tender_no: tenderNo,
                        subject,
                        unit_name: unitName,
                        unit_id: unit.id,
                        unit_short_name: unit.shortName,
                        publication_date: pubDate,
                        award_date: awardDate,
                        award_upload_date: awardUploadDate,
                        detail_url: viewLink
                    });
                }
            }
        });

        this.stats.totalDiscovered = list.length;
        this.emit('discovered', { total: list.length, unit: unitKey });
        return list;
    }

    parseDetailPage(html, fallbackData = {}) {
        const $ = cheerio.load(html);
        const fullText = $('.entry-content').text();

        function extract(label, endPattern) {
            const regex = new RegExp(label + '\\s*:\\s*([\\s\\S]*?)(?:' + (endPattern || '\n|$') + ')', 'i');
            const match = fullText.match(regex);
            return match ? match[1].replace(/\s+/g, ' ').trim() : '';
        }

        const title = $('h1.entry-title').text().trim() || fallbackData.subject || '';
        const tenderNo = extract('FOR TENDER NO', 'Unit Name') || fallbackData.tender_no;
        const unitName = extract('Unit Name', 'Name of Contractor') || fallbackData.unit_name || fallbackData.unit_short_name || 'SPMCIL Unit';
        const contractorName = extract('Name of Contractor', 'Value of Contract');
        const contractValue = extract('Value of Contract', 'Item/Nature of work');
        const itemNature = extract('Item/Nature of work', 'Mode of Tender Enquiry') || title;
        const modeOfEnquiry = extract('Mode of Tender Enquiry', 'Date of Publication');
        const nitDate = extract('Date of Publication of NIT', 'Type of Bidding') || fallbackData.publication_date;
        const biddingType = extract('Type of Bidding', 'Last Date of Receipt');
        const lastDate = extract('Last Date of Receipt', 'Nos\\. of Tenders Recd');
        const tendersReceived = extract('Nos\\. of Tenders Recd\\.?', 'Nos\\. of Parties Qualified');
        const partiesQualifiedCount = extract('Nos\\. of Parties Qualified after technical evalution', 'Nos\\. of Parties DisQualified');
        const partiesDisqualifiedCount = extract('Nos\\. of Parties DisQualified after technical evalution', 'Names of Parties Qualified');
        const qualifiedParties = extract('Names of Parties Qualified after technical evalution', 'Names of Parties DisQualified');
        const disqualifiedParties = extract('Names of Parties DisQualified after technical evalution', 'Awarded to Lowest');
        const awardedToLowest = extract('Awarded to Lowest', 'Scheduled Date of completion');
        const scheduledCompletionDate = extract('Scheduled Date of completion of supplies', 'Contract No');
        const contractNo = extract('Contract No', 'Contract Date');
        const contractDate = extract('Contract Date', 'Actual Date of Start');
        const actualStartDate = extract('Actual Date of Start of Work', 'Actual Date of Completion');
        const actualCompletionDate = extract('Actual Date of Completion', 'Award Date');
        const awardDate = extract('Award Date', 'Award Upload Date') || fallbackData.award_date;
        const awardUploadDate = extract('Award Upload Date', 'Reasons for delay|Remark|$') || fallbackData.award_upload_date;
        const delayReasons = extract('Reasons for delay if any', 'Remark if any');
        const remarks = extract('Remark if any', '←|DETAILS|Previous|$');

        return {
            tender_no: tenderNo,
            title,
            unit_name: unitName,
            unit_id: fallbackData.unit_id || 'spmcil',
            unit_short_name: fallbackData.unit_short_name || 'SPMCIL',
            contractor_name: contractorName || 'Not Disclosed',
            contract_value: contractValue,
            item_nature: itemNature,
            mode_of_enquiry: modeOfEnquiry,
            nit_date: nitDate,
            bidding_type: biddingType,
            last_date: lastDate,
            tenders_received: tendersReceived,
            parties_qualified_count: partiesQualifiedCount,
            parties_disqualified_count: partiesDisqualifiedCount,
            qualified_parties: qualifiedParties,
            disqualified_parties: disqualifiedParties,
            awarded_to_lowest: awardedToLowest,
            scheduled_completion_date: scheduledCompletionDate,
            contract_no: contractNo,
            contract_date: contractDate,
            actual_start_date: actualStartDate,
            actual_completion_date: actualCompletionDate,
            award_date: awardDate,
            award_upload_date: awardUploadDate,
            delay_reasons: delayReasons,
            remarks: remarks,
            detail_url: fallbackData.detail_url || ''
        };
    }

    async crawlDetail(item, unitKey = 'igmk') {
        if (!item.detail_url) {
            storage.saveTender(item);
            return item;
        }

        const unit = UNITS[unitKey] || UNITS.igmk;
        const html = await this.fetchWithRetry(item.detail_url, {
            headers: { 'Referer': `${unit.baseUrl}/en/awarded-tenders/` }
        });

        const tender = this.parseDetailPage(html, item);
        storage.saveTender(tender);
        return tender;
    }

    async startCrawl({ unit = 'igmk', limit = 0, forceRefresh = false, minDelay = 400, maxDelay = 900 } = {}) {
        if (this.isRunning) {
            console.log(`[SPMCIL] Crawler is already running.`);
            return;
        }

        this.isRunning = true;
        this.stats = { totalDiscovered: 0, alreadyCached: 0, crawled: 0, errors: 0, currentTender: '', currentUnit: unit };

        try {
            const unitObj = UNITS[unit] || UNITS.igmk;
            console.log('\n======================================================');
            console.log(`🚀 [SPMCIL Awarded Tenders: ${unitObj.name}]`);
            console.log(`🌐 Source: ${unitObj.baseUrl}/en/awarded-tenders/`);
            console.log('======================================================\n');

            const masterList = await this.crawlListing(unit);
            console.log(`[${unitObj.shortName}] Total Awarded Tenders Discovered: ${masterList.length}`);

            const targetList = limit > 0 ? masterList.slice(0, limit) : masterList;

            for (let i = 0; i < targetList.length; i++) {
                if (!this.isRunning) break;

                const item = targetList[i];
                const progressText = `[${i + 1}/${targetList.length}]`;

                if (!forceRefresh && storage.has(item.tender_no)) {
                    this.stats.alreadyCached++;
                    continue;
                }

                this.stats.currentTender = item.tender_no;
                this.emit('progress', {
                    index: i + 1,
                    total: targetList.length,
                    tender_no: item.tender_no,
                    unit
                });

                try {
                    const tender = await this.crawlDetail(item, unit);
                    this.stats.crawled++;
                    console.log(`[${unitObj.shortName}] ${progressText} ✅ Tender: ${item.tender_no.slice(0, 30)}... | Winner: ${tender.contractor_name} | Val: ${tender.contract_value}`);
                    this.emit('tender', tender);
                } catch (err) {
                    this.stats.errors++;
                    console.error(`[${unitObj.shortName}] ${progressText} ❌ Error: ${item.tender_no} - ${err.message}`);
                }

                await humanDelay(minDelay, maxDelay);
            }

            console.log('\n======================================================');
            console.log(`✨ [${unitObj.shortName} Awarded Tenders Crawl Complete!]`);
            console.log(`📊 Discovered: ${this.stats.totalDiscovered} | New Crawled: ${this.stats.crawled} | Cached: ${this.stats.alreadyCached} | Errors: ${this.stats.errors}`);
            console.log('======================================================\n');

            this.emit('done', this.stats);

        } catch (err) {
            console.error(`[SPMCIL] Fatal crawl error:`, err.message);
            this.emit('error', err);
        } finally {
            this.isRunning = false;
        }
    }

    stop() {
        this.isRunning = false;
        console.log('[SPMCIL] Stop requested.');
    }
}

module.exports = new SPMCILAwardedCrawler();
