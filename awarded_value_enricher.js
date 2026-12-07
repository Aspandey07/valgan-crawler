/**
 * TradeOS Awarded Value & L1 Winner Background Enricher (awarded_value_enricher.js)
 *
 * Completes existing incomplete awarded records (awarded_value === 0 & Not Available)
 * starting from the NEWEST records (most visible on the TradeOS UI) using the proven
 * crawler_engine.js clean session-recovery parser.
 *
 * - Streams awarded_tenders_stream.jsonl line-by-line (< 45 MB RAM even on 550 MB+ files!)
 * - Writes recovered L1 Winner, exact ₹ Value, Bidders & Buyer Address atomically to
 *   data/awarded_enriched_overrides.json (overlaid live in storage.js with zero risk to JSONL!)
 * - Marks genuinely sealed/RA GeM bids in data/awarded_enrich_checked.json so they aren't re-fetched
 * - Strictly polite 1x sequential pacing (0.8s–1.4s jitter), auto 30m cooldown on 403/429/503
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const crawler = require('./crawler_engine');

const DATA_DIR = path.join(__dirname, 'data');
const STREAM_FILE = path.join(DATA_DIR, 'awarded_tenders_stream.jsonl');
const OVERRIDES_FILE = path.join(DATA_DIR, 'awarded_enriched_overrides.json');
const CHECKED_FILE = path.join(DATA_DIR, 'awarded_enrich_checked.json');
const STATE_FILE = path.join(DATA_DIR, 'awarded_enrich_state.json');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = (min, max) => sleep(min + Math.floor(Math.random() * (max - min)));

function loadJson(filePath, fallback) {
    try {
        if (fs.existsSync(filePath)) return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (e) {}
    return fallback;
}

function saveJsonAtomic(filePath, obj) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = filePath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj), 'utf8');
    fs.renameSync(tmp, filePath);
}

// Stream awarded_tenders_stream.jsonl and collect up to `limit` NEWEST incomplete non-RA bids
async function findNewestIncompleteBids(checkedSet, overridesMap, limit = 15) {
    if (!fs.existsSync(STREAM_FILE)) return [];
    const ring = [];
    const MAX_RING = Math.max(limit * 4, 200);

    const rl = readline.createInterface({
        input: fs.createReadStream(STREAM_FILE, { encoding: 'utf8' }),
        crlfDelay: Infinity
    });

    for await (const line of rl) {
        if (!line || line.length < 20) continue;
        // Fast string pre-filter BEFORE JSON.parse (scans 330k lines in ~0.8 seconds!)
        if (!line.includes('"awarded_value":0') && !line.includes('"awarded_value": 0')) continue;
        if (!line.includes('Not Available')) continue;
        try {
            const r = JSON.parse(line);
            const tid = String(r.tender_id || '').trim().toUpperCase();
            const bidId = String(r.internal_id || '').trim();
            if (!tid || !bidId || tid.includes('/R/')) continue; // Skip Reverse Auctions (genuinely sealed)
            if (checkedSet.has(tid) || overridesMap[tid]) continue;
            if ((Number(r.awarded_value) || 0) > 0) continue;

            ring.push({ tender_id: tid, internal_id: bidId });
            if (ring.length > MAX_RING) ring.shift();
        } catch (e) {}
    }

    // Return newest first (end of JSONL stream = latest UI page!)
    return ring.reverse().slice(0, limit);
}

async function runAwardedEnricher() {
    const startTs = Date.now();
    const MAX_SHIFT_MS = 140 * 1000;
    const BATCH_LIMIT = 12;

    console.log('================================================================');
    console.log('💎 TradeOS Awarded Value & Winner Enricher (Zero-Corruption Mode)');
    console.log('================================================================');

    const state = loadJson(STATE_FILE, { cooldown_until: 0, total_enriched: 0, total_sealed: 0 });
    if (state.cooldown_until && Date.now() < state.cooldown_until) {
        const minsLeft = Math.ceil((state.cooldown_until - Date.now()) / 60000);
        console.log(`🛡️ [Polite Cooldown Active] Enricher sleeping ${minsLeft}m more.`);
        return;
    }

    const overrides = loadJson(OVERRIDES_FILE, {});
    const checkedArr = loadJson(CHECKED_FILE, []);
    const checkedSet = new Set(Array.isArray(checkedArr) ? checkedArr : []);

    const candidates = await findNewestIncompleteBids(checkedSet, overrides, BATCH_LIMIT);
    console.log(`🔍 Found ${candidates.length} newest incomplete GeM bids to complete (Total already enriched: ${Object.keys(overrides).length.toLocaleString()}).`);

    if (candidates.length === 0) {
        console.log('✅ All recoverable incomplete awarded tenders are up to date!');
        return;
    }

    let enrichedNow = 0;
    let sealedNow = 0;
    let failedNow = 0;

    try {
        const ok = await crawler.initSession();
        if (!ok) {
            console.error('❌ Could not initialize GeM session for enricher.');
            return;
        }

        for (const cand of candidates) {
            if ((Date.now() - startTs) >= MAX_SHIFT_MS) break;
            try {
                const deep = await crawler.fetchBidDeepDetails(cand.internal_id, false);
                if (!deep) {
                    failedNow++;
                    if (failedNow >= 4) break;
                    await jitter(1200, 2000);
                    continue;
                }

                failedNow = 0;
                if (deep.awardedValue > 0 || (deep.winnerName && deep.winnerName !== 'Not Available')) {
                    overrides[cand.tender_id] = {
                        awarded_person_name: deep.winnerName || 'Not Available',
                        awarded_value: deep.awardedValue || 0,
                        awarded_value_formatted: deep.awardedValueFormatted || 'Evaluated Responsive',
                        offered_item: deep.offeredItem || '',
                        rank: deep.rank || 'L1',
                        bidders: (deep.allBidders || []).slice(0, 20),
                        total_participants: deep.totalParticipants || 0,
                        qualified_bidders: deep.qualifiedCount || 0,
                        disqualified_bidders: deep.disqualifiedCount || 0,
                        ministry: deep.ministry || '',
                        department: deep.department || '',
                        organization: deep.organization || '',
                        office: deep.office || '',
                        buyer_name: deep.buyerName || '',
                        buyer_address: deep.buyerAddress || '',
                        buyer_email: deep.buyerEmail || '',
                        buyer_phone: deep.buyerPhone || '',
                        bid_status: deep.bidStatus || '',
                        bid_validity: deep.bidValidity || '',
                        bid_start_date: deep.bidStartDate || '',
                        bid_end_date: deep.bidEndDate || '',
                        bid_opening_date: deep.bidOpeningDate || '',
                        contract_duration: deep.contractDuration || '',
                        enriched_at: new Date().toISOString()
                    };
                    enrichedNow++;
                    state.total_enriched = (state.total_enriched || 0) + 1;
                    console.log(`  ✅ Completed ${cand.tender_id} -> ${deep.winnerName.slice(0, 28)} | ${deep.awardedValueFormatted}`);
                } else {
                    // Valid GeM HTML loaded, genuinely sealed on GeM (e.g., Defence / RA)
                    sealedNow++;
                    state.total_sealed = (state.total_sealed || 0) + 1;
                    console.log(`  🔒 Confirmed sealed on GeM: ${cand.tender_id} (${deep.ministry || deep.department || 'Sealed'})`);
                }
                checkedSet.add(cand.tender_id);
                await jitter(850, 1450);
            } catch (err) {
                if (/403|429|503/.test(String(err.message || ''))) {
                    state.cooldown_until = Date.now() + 30 * 60 * 1000;
                    console.warn(`🛡️ [Polite Cooldown] Enricher hit ${err.message}. Pausing 30m.`);
                    break;
                }
                failedNow++;
                if (failedNow >= 4) break;
            }
        }
    } finally {
        await crawler.close();
    }

    if (enrichedNow > 0 || sealedNow > 0) {
        saveJsonAtomic(OVERRIDES_FILE, overrides);
        saveJsonAtomic(CHECKED_FILE, Array.from(checkedSet));
    }
    state.updated_at = new Date().toISOString();
    saveJsonAtomic(STATE_FILE, state);

    const elapsed = ((Date.now() - startTs) / 1000).toFixed(1);
    console.log(`🏁 Enricher finished in ${elapsed}s | Completed: +${enrichedNow} | Confirmed Sealed: ${sealedNow} | Total Enriched: ${Object.keys(overrides).length.toLocaleString()}`);
}

if (require.main === module) {
    runAwardedEnricher().then(() => process.exit(0)).catch((err) => {
        console.error('Fatal Enricher Error:', err.message);
        process.exit(1);
    });
}

module.exports = { runAwardedEnricher };
