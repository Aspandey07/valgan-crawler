/**
 * Multi-Organization Balanced GeM & State Awarded Tenders Harvester
 * 
 * Features:
 * - Fair Time Allocation across ALL Central Ministries, Departments, Apex Bodies, PSUs & States
 * - Prevents Department of Military Affairs from monopolizing harvest time
 * - Persistent per-target cursor (last_page checkpointing): NEVER skips historical data, walks backwards smoothly
 * - High-speed 4x concurrent deep detail extraction
 * - 3-Minute / 5-Page polite rotating window per target: cycles through ALL 50+ orgs every ~2 hours
 * - Deduplication against existing database
 * - Dual-packet (Two Packet & Single Packet) result parsing
 * - Automatic session refresh on token expiry
 */

const crawler = require('./crawler_engine');
const storage = require('./storage');
const fs = require('fs');
const path = require('path');

const CONCURRENCY = 2; // Safe 2x polite concurrency inside single browser = ~2x awarded capture while keeping 1-vCPU low!
const MAX_TARGET_MS = 3.5 * 60 * 1000; // 3.5 minutes max per target per pass
const MAX_PAGES_PER_PASS = 8; // Up to 80 fully enriched tenders per target before rotating politely
const jitterSleep = (minMs, maxMs) => new Promise(r => setTimeout(r, minMs + Math.floor(Math.random() * (maxMs - minMs))));
let consecutiveRateLimits = 0;
let consecutiveTransientErrors = 0;

const TARGETS = [
    // --- 0. All-India Real-Time Chronological Stream (All 60+ Ministries) ---
    { name: 'All-India Real-Time Stream', query: '', type: 'all_india', state: 'National' },

    // --- 1. Education, Higher Learning & Research ---
    { name: 'Ministry of Education', query: 'Ministry of Education', type: 'ministry', state: 'National' },
    { name: 'Higher Education & Universities', query: 'University', type: 'education', state: 'National' },
    { name: 'IIT & NIT Technology Institutes', query: 'Institute of Technology', type: 'education', state: 'National' },
    { name: 'CSIR & Scientific Labs', query: 'Council of Scientific', type: 'research', state: 'National' },

    // --- 2. Healthcare, Medical & Family Welfare ---
    { name: 'Ministry of Health & Family Welfare', query: 'Health and Family Welfare', type: 'ministry', state: 'National' },
    { name: 'AIIMS & Apex Medical Institutes', query: 'AIIMS', type: 'healthcare', state: 'National' },
    { name: 'ESIC & Central Hospitals', query: 'ESIC', type: 'healthcare', state: 'National' },

    // --- 3. Railways, Transport & Infrastructure ---
    { name: 'Indian Railways (All Zones)', query: 'Indian Railways', type: 'ministry', state: 'National' },
    { name: 'CPWD (Central Public Works)', query: 'CPWD', type: 'department', state: 'National' },
    { name: 'Road Transport & Highways (NHAI)', query: 'Road Transport', type: 'ministry', state: 'National' },
    { name: 'Airports Authority of India (AAI)', query: 'Airports Authority', type: 'psu', state: 'National' },

    // --- 4. Energy, Power, Coal & Petroleum ---
    { name: 'Ministry of Power & Energy', query: 'Ministry of Power', type: 'ministry', state: 'National' },
    { name: 'NTPC Limited', query: 'NTPC', type: 'psu', state: 'National' },
    { name: 'Power Grid Corporation', query: 'Power Grid', type: 'psu', state: 'National' },
    { name: 'Coal India Limited', query: 'Coal India', type: 'psu', state: 'National' },
    { name: 'ONGC (Oil & Natural Gas)', query: 'ONGC', type: 'psu', state: 'National' },
    { name: 'Indian Oil (IOCL)', query: 'Indian Oil', type: 'psu', state: 'National' },
    { name: 'Bharat Petroleum (BPCL)', query: 'Bharat Petroleum', type: 'psu', state: 'National' },
    { name: 'GAIL India', query: 'GAIL', type: 'psu', state: 'National' },

    // --- 5. Housing, Urban Affairs & Water Resources ---
    { name: 'Housing & Urban Affairs (MoHUA)', query: 'Housing and Urban Affairs', type: 'ministry', state: 'National' },
    { name: 'Ministry of Jal Shakti (Water)', query: 'Jal Shakti', type: 'ministry', state: 'National' },
    { name: 'Smart City & Municipal Missions', query: 'Smart City', type: 'urban', state: 'National' },

    // --- 6. Finance, Revenue & Commercial Bodies ---
    { name: 'Department of Revenue & GST/Tax', query: 'Department of Revenue', type: 'department', state: 'National' },
    { name: 'Department of Financial Services', query: 'Financial Services', type: 'department', state: 'National' },
    { name: 'Food Corporation of India (FCI)', query: 'Food Corporation', type: 'psu', state: 'National' },
    { name: 'Heavy Industry & Manufacturing', query: 'Heavy Industry', type: 'ministry', state: 'National' },
    { name: 'BHEL & Heavy Engineering', query: 'BHEL', type: 'psu', state: 'National' },
    { name: 'SAIL (Steel Authority of India)', query: 'SAIL', type: 'psu', state: 'National' },

    // --- 7. Science, IT, Space & Atomic Energy ---
    { name: 'Department of Atomic Energy (BARC/NPCIL)', query: 'Department of Atomic Energy', type: 'department', state: 'National' },
    { name: 'Indian Space Research (ISRO)', query: 'Space', type: 'department', state: 'National' },
    { name: 'Electronics & Information Tech (MeitY)', query: 'Electronics and Information Technology', type: 'ministry', state: 'National' },
    { name: 'Department of Telecommunications & BSNL', query: 'Telecommunications', type: 'ministry', state: 'National' },
    { name: 'Agriculture & ICAR Research', query: 'Agriculture', type: 'ministry', state: 'National' },

    // --- 8. Defence & Security (Controlled Share) ---
    { name: 'Department of Military Affairs', query: 'Department of Military Affairs', type: 'defence', state: 'National' },
    { name: 'Department of Defence Production', query: 'Defence Production', type: 'defence', state: 'National' },
    { name: 'Central Armed Police (CRPF/CISF/BSF)', query: 'CRPF', type: 'security', state: 'National' },

    // --- 9. Major Indian States (State Government Departments & Local Bodies) ---
    { name: 'Maharashtra', query: 'Maharashtra', type: 'state', state: 'Maharashtra' },
    { name: 'Uttar Pradesh', query: 'Uttar Pradesh', type: 'state', state: 'Uttar Pradesh' },
    { name: 'Bihar', query: 'Bihar', type: 'state', state: 'Bihar' },
    { name: 'West Bengal', query: 'West Bengal', type: 'state', state: 'West Bengal' },
    { name: 'Gujarat', query: 'Gujarat', type: 'state', state: 'Gujarat' },
    { name: 'Madhya Pradesh', query: 'Madhya Pradesh', type: 'state', state: 'Madhya Pradesh' },
    { name: 'Rajasthan', query: 'Rajasthan', type: 'state', state: 'Rajasthan' },
    { name: 'Karnataka', query: 'Karnataka', type: 'state', state: 'Karnataka' },
    { name: 'Tamil Nadu', query: 'Tamil Nadu', type: 'state', state: 'Tamil Nadu' },
    { name: 'Delhi NCR', query: 'Delhi', type: 'state', state: 'Delhi' },
    { name: 'Haryana', query: 'Haryana', type: 'state', state: 'Haryana' },
    { name: 'Punjab', query: 'Punjab', type: 'state', state: 'Punjab' },
    { name: 'Odisha', query: 'Odisha', type: 'state', state: 'Odisha' },
    { name: 'Telangana', query: 'Telangana', type: 'state', state: 'Telangana' },
    { name: 'Andhra Pradesh', query: 'Andhra Pradesh', type: 'state', state: 'Andhra Pradesh' },
    { name: 'Assam & North East', query: 'Assam', type: 'state', state: 'Assam' },
    { name: 'Kerala', query: 'Kerala', type: 'state', state: 'Kerala' },
    { name: 'Jharkhand', query: 'Jharkhand', type: 'state', state: 'Jharkhand' },
    { name: 'Chhattisgarh', query: 'Chhattisgarh', type: 'state', state: 'Chhattisgarh' },
    { name: 'Uttarakhand', query: 'Uttarakhand', type: 'state', state: 'Uttarakhand' }
];

const DB_PATH = path.join(__dirname, 'data', 'awarded_tenders.json');
const cursorFile = path.join(__dirname, 'data', 'crawler_cursor_gem_state.json');

let persistedKeySet = null;

function ensurePersistedKeySet() {
    if (persistedKeySet) return persistedKeySet;
    try {
        const keysFile = path.join(__dirname, 'data', 'awarded_keys.json');
        if (fs.existsSync(keysFile)) {
            const arr = JSON.parse(fs.readFileSync(keysFile, 'utf8'));
            if (Array.isArray(arr) && arr.length > 0) {
                persistedKeySet = new Set(arr.map(k => String(k || '').trim().toUpperCase()).filter(Boolean));
                return persistedKeySet;
            }
        }
        const keys = storage.getAllAwardedKeys();
        persistedKeySet = (keys && keys.size > 0) ? new Set(Array.from(keys).map(k => String(k || '').trim().toUpperCase()).filter(Boolean)) : new Set();
        return persistedKeySet;
    } catch (e) {
        persistedKeySet = new Set();
        return persistedKeySet;
    }
}

function saveHarvestedBatch(tenders) {
    if (!tenders || tenders.length === 0) return 0;
    try {
        const diskKeys = ensurePersistedKeySet();
        const uniqueNew = [];
        for (const t of tenders) {
            if (!t || !t.tender_id) continue;
            const key = String(t.tender_id).trim().toUpperCase();
            if (!key || diskKeys.has(key)) continue;
            diskKeys.add(key);
            // Attach verifiable official GeM notice & award document URLs
            if (t.internal_id) {
                if (!t.detail_url) t.detail_url = `https://bidplus.gem.gov.in/showbidDocument/${t.internal_id}`;
                if (!t.award_result_url) t.award_result_url = `https://bidplus.gem.gov.in/bidding/bid/getBidResultView/${t.internal_id}`;
            }
            uniqueNew.push(t);
        }
        if (uniqueNew.length === 0) {
            console.log('  [Dedup] All tenders in batch already exist on disk. 0 duplicates written.');
            return 0;
        }
        const streamFile = path.join(__dirname, 'data', 'awarded_tenders_stream.jsonl');
        const lines = uniqueNew.map(t => JSON.stringify(t)).join('\n') + '\n';
        fs.appendFileSync(streamFile, lines, 'utf8');

        // Atomically persist deduplicated keys index
        const keysFile = path.join(__dirname, 'data', 'awarded_keys.json');
        const tmpKeys = keysFile + '.tmp';
        fs.writeFileSync(tmpKeys, JSON.stringify(Array.from(diskKeys)), 'utf8');
        fs.renameSync(tmpKeys, keysFile);
        return uniqueNew.length;
    } catch (e) {
        console.error('Error saving stream batch:', e.message);
        return 0;
    }
}

function loadCursor() {
    try {
        if (fs.existsSync(cursorFile)) {
            const data = JSON.parse(fs.readFileSync(cursorFile, 'utf8'));
            if (!data.targets) data.targets = {};
            return data;
        }
    } catch(e) {}
    return { last_target_index: 0, last_target_name: '', cycle: 1, total_harvested: 0, targets: {}, updated_at: '' };
}

function saveCursor(cursor) {
    try {
        cursor.updated_at = new Date().toISOString();
        fs.writeFileSync(cursorFile, JSON.stringify(cursor, null, 2), 'utf8');
    } catch(e) {}
}

function loadExistingKeys() {
    // Return an independent copy so in-loop tracking never masks disk writes inside saveHarvestedBatch()
    return new Set(ensurePersistedKeySet());
}

function detectState(address, defaultState) {
    if (!address) return defaultState;
    const lower = address.toLowerCase();
    const stateMap = [
        ['maharashtra', 'Maharashtra'],
        ['mumbai', 'Maharashtra'],
        ['pune', 'Maharashtra'],
        ['nagpur', 'Maharashtra'],
        ['uttar pradesh', 'Uttar Pradesh'],
        ['lucknow', 'Uttar Pradesh'],
        ['noida', 'Uttar Pradesh'],
        ['kanpur', 'Uttar Pradesh'],
        ['bihar', 'Bihar'],
        ['patna', 'Bihar'],
        ['west bengal', 'West Bengal'],
        ['kolkata', 'West Bengal'],
        ['gujarat', 'Gujarat'],
        ['ahmedabad', 'Gujarat'],
        ['gandhinagar', 'Gujarat'],
        ['rajasthan', 'Rajasthan'],
        ['jaipur', 'Rajasthan'],
        ['madhya pradesh', 'Madhya Pradesh'],
        ['bhopal', 'Madhya Pradesh'],
        ['indore', 'Madhya Pradesh'],
        ['karnataka', 'Karnataka'],
        ['bengaluru', 'Karnataka'],
        ['tamil nadu', 'Tamil Nadu'],
        ['chennai', 'Tamil Nadu'],
        ['delhi', 'Delhi'],
        ['haryana', 'Haryana'],
        ['punjab', 'Punjab'],
        ['chandigarh', 'Punjab'],
        ['odisha', 'Odisha'],
        ['bhubaneswar', 'Odisha'],
        ['telangana', 'Telangana'],
        ['hyderabad', 'Telangana'],
        ['andhra pradesh', 'Andhra Pradesh'],
        ['assam', 'Assam'],
        ['guwahati', 'Assam'],
        ['kerala', 'Kerala'],
        ['jharkhand', 'Jharkhand'],
        ['ranchi', 'Jharkhand'],
        ['chhattisgarh', 'Chhattisgarh'],
        ['raipur', 'Chhattisgarh'],
        ['uttarakhand', 'Uttarakhand'],
        ['dehradun', 'Uttarakhand']
    ];

    for (const [kw, st] of stateMap) {
        if (lower.includes(kw)) return st;
    }
    return defaultState;
}

async function harvest() {
    const cursor = loadCursor();
    let startIndex = cursor.last_target_index || 0;
    if (startIndex >= TARGETS.length) {
        startIndex = 0;
        cursor.cycle = (cursor.cycle || 1) + 1;
    }

    console.log('====================================================================');
    console.log('🚀 MULTI-ORGANIZATION BALANCED GeM AWARDED TENDERS HARVESTER');
    console.log(`⚡ Concurrency: ${CONCURRENCY}x Parallel Requests | Target Window: 2.5 Min / 5 Pages Max`);
    console.log(`📋 Total Target Segments: ${TARGETS.length} (Ministries + PSUs + Education + States)`);
    console.log(`📍 Resuming Segment #${startIndex + 1} (${TARGETS[startIndex].name}) | Cycle #${cursor.cycle}`);
    console.log('====================================================================\n');

    await crawler.initSession();
    let existingKeys = loadExistingKeys();
    console.log(`Loaded ${existingKeys.size} existing awarded tenders in database.`);

    let grandTotalAdded = 0;

    for (let tIdx = startIndex; tIdx < TARGETS.length; tIdx++) {
        const target = TARGETS[tIdx];
        const targetStartTime = Date.now();
        
        // Target cursor: resume from last fetched page
        if (!cursor.targets) cursor.targets = {};
        if (!cursor.targets[target.name]) {
            cursor.targets[target.name] = { last_page: 1, total_harvested: 0 };
        }
        const targetCursor = cursor.targets[target.name];
        let deepPage = targetCursor.last_page || 1;
        // If deep cursor is past page 15, check Page 1 first to capture TODAY'S brand-new awarded contracts!
        let checkFrontPageFirst = deepPage > 15;
        let page = checkFrontPageFirst ? 1 : deepPage;

        console.log(`\n--------------------------------------------------------------------`);
        console.log(`🎯 [${tIdx + 1}/${TARGETS.length}] Harvesting: ${target.name} (Query: "${target.query}")`);
        console.log(`   Type: ${target.type.toUpperCase()} | Starting at Page: ${page}${checkFrontPageFirst ? ` (then deep Page ${deepPage})` : ''} | Previous Total: ${targetCursor.total_harvested || 0}`);
        console.log(`--------------------------------------------------------------------`);

        let targetAdded = 0;
        let pagesCrawledThisPass = 0;
        let consecutiveDuplicatePages = 0;

        while (pagesCrawledThisPass < MAX_PAGES_PER_PASS) {
            const elapsedMs = Date.now() - targetStartTime;
            if (elapsedMs >= MAX_TARGET_MS) {
                console.log(`\n⏰ [${target.name}] Dedicated time window reached (2.5 mins). Added ${targetAdded} tenders.`);
                break;
            }

            try {
                process.stdout.write(`Fetching page ${page} for ${target.name}... `);
                let pageResult = null;
                try {
                    pageResult = await crawler.fetchAwardedBidsPage(page, target.query);
                } catch(fetchErr) {
                    console.log('Session refresh needed, re-initializing session...');
                    await crawler.initSession();
                    pageResult = await crawler.fetchAwardedBidsPage(page, target.query);
                }

                if (!pageResult || !pageResult.docs || pageResult.docs.length === 0) {
                    console.log(`\n🏁 [${target.name}] End of portal records reached at page ${page}. Resetting page to 1 for next cycle.`);
                    targetCursor.last_page = 1;
                    saveCursor(cursor);
                    break;
                }

                const docs = pageResult.docs;
                const totalFound = pageResult.totalFound || 0;
                pagesCrawledThisPass++;

                // Fast normalized deduplication check
                const freshDocs = docs.filter(doc => {
                    const b_id = String(doc.b_id ? doc.b_id[0] : doc.id || '').trim().toUpperCase();
                    const bid_no = String(doc.b_bid_number ? doc.b_bid_number[0] : `GEM/${b_id}`).trim().toUpperCase();
                    return bid_no && !existingKeys.has(bid_no) && (!b_id || !existingKeys.has(b_id));
                });

                if (freshDocs.length === 0) {
                    if (checkFrontPageFirst) {
                        console.log(`Front Page 1 already synced. Jumping directly to deep Page ${deepPage}...`);
                        checkFrontPageFirst = false;
                        page = deepPage;
                        await jitterSleep(900, 1400);
                        continue;
                    }
                    consecutiveDuplicatePages++;
                    console.log(`All ${docs.length} bids already in DB (Duplicate streak: ${consecutiveDuplicatePages}).`);
                    
                    // Skip faster after 3 consecutive all-duplicate pages so we never stall on overlapping segments
                    if (consecutiveDuplicatePages >= 3) {
                        console.log(`⚡ [${target.name}] Streak of duplicates reached. Moving to next target.`);
                        targetCursor.last_page = page + 1;
                        saveCursor(cursor);
                        break;
                    }
                    page++;
                    targetCursor.last_page = page;
                    saveCursor(cursor);
                    await jitterSleep(800, 1300);
                    continue;
                }

                consecutiveDuplicatePages = 0;
                console.log(`Found ${docs.length} bids (${freshDocs.length} fresh). Deep-fetching with ${CONCURRENCY}x concurrency...`);

                const batchToSave = [];

                // 4x Concurrent Deep Fetching
                for (let i = 0; i < freshDocs.length; i += CONCURRENCY) {
                    const chunk = freshDocs.slice(i, i + CONCURRENCY);
                    const chunkResults = await Promise.all(chunk.map(async (doc) => {
                        const b_id = doc.b_id ? doc.b_id[0] : doc.id;
                        const bid_no = doc.b_bid_number ? doc.b_bid_number[0] : `GEM/${b_id}`;
                        const category = doc.b_category_name ? doc.b_category_name[0] : (doc.bd_category_name ? doc.bd_category_name[0] : 'General');
                        const isSinglePacket = doc.ba_is_single_packet === 1 || 
                            (Array.isArray(doc.ba_is_single_packet) && doc.ba_is_single_packet[0] == 1) || 
                            doc.ba_is_single_packet === '1';

                        try {
                            const deep = await crawler.fetchBidDeepDetails(b_id, isSinglePacket);
                            // STRICT QUALITY GUARD: If deep result fetch failed (network/session drop),
                            // do NOT save an incomplete "Not Available (₹ 0)" shell! Skip cleanly.
                            if (!deep) return null;

                            const buyerAddr = deep.buyerAddress || '';
                            const resolvedState = detectState(buyerAddr, target.state);

                            const minName = deep.ministry || (doc.ba_official_details_minName ? doc.ba_official_details_minName[0] : 'Government of India');
                            const deptName = deep.department || (doc.ba_official_details_deptName ? doc.ba_official_details_deptName[0] : '');

                            return {
                                tender_id: bid_no,
                                internal_id: String(b_id),
                                title: category,
                                category: category,
                                source_state: resolvedState,
                                state: resolvedState,
                                ministry: minName,
                                department: deptName,
                                organization: deep.organization || (deptName || minName),
                                office: deep.office || '',
                                buyer_name: deep.buyerName || (doc['b.b_created_by'] ? doc['b.b_created_by'][0] : ''),
                                buyer_address: buyerAddr,
                                buyer_email: deep.buyerEmail || '',
                                buyer_phone: deep.buyerPhone || '',
                                awarded_person_name: deep.winnerName || 'Not Available',
                                awarded_value: deep.awardedValue || 0,
                                awarded_value_formatted: deep.awardedValueFormatted || '₹ 0',
                                offered_item: deep.offeredItem || '',
                                rank: deep.rank || 'L1',
                                total_quantity: deep.quantity || (doc.b_total_quantity ? doc.b_total_quantity[0] : 1),
                                bid_status: deep.bidStatus || '',
                                bid_validity: deep.bidValidity || '',
                                bid_start_date: deep.bidStartDate || '',
                                bid_end_date: deep.bidEndDate || '',
                                bid_opening_date: deep.bidOpeningDate || '',
                                contract_duration: deep.contractDuration || '',
                                total_participants: deep.totalParticipants || (deep.allBidders ? deep.allBidders.length : 0),
                                qualified_bidders: deep.qualifiedCount || 0,
                                disqualified_bidders: deep.disqualifiedCount || 0,
                                sealed_on_gem: !deep.hasFinancialEvaluation && !(deep.awardedValue > 0),
                                award_date: doc.final_end_date_sort ? doc.final_end_date_sort[0] : new Date().toISOString(),
                                bidders: deep.allBidders || [],
                                source: 'Government e-Marketplace (GeM)',
                                created_at: new Date().toISOString(),
                                updated_at: new Date().toISOString()
                            };
                        } catch(e) {
                            if (/403|429|503/.test(String(e.message || ''))) throw e;
                            return null;
                        }
                    }));

                    for (const item of chunkResults) {
                        if (item) {
                            batchToSave.push(item);
                            existingKeys.add(String(item.tender_id || '').trim().toUpperCase());
                            targetAdded++;
                            grandTotalAdded++;
                            const orgDisplay = (item.department || item.ministry || 'Govt').slice(0, 30);
                            process.stdout.write(`  + [${item.rank}] ${item.tender_id} | ${orgDisplay} -> ${item.awarded_person_name.slice(0, 20)} (${item.awarded_value_formatted})\n`);
                        }
                    }

                    await jitterSleep(900, 1500);
                }

                consecutiveRateLimits = 0;
                consecutiveTransientErrors = 0;

                if (batchToSave.length > 0) {
                    const writtenCount = saveHarvestedBatch(batchToSave);
                    console.log(`Saved batch of ${writtenCount}/${batchToSave.length} fresh tenders to stream storage (Target total: ${targetAdded}).`);
                    targetCursor.total_harvested = (targetCursor.total_harvested || 0) + writtenCount;
                    if (!checkFrontPageFirst) {
                        targetCursor.last_page = page + 1;
                    }
                    saveCursor(cursor);
                }

                if (checkFrontPageFirst) {
                    checkFrontPageFirst = false;
                    page = deepPage;
                    await jitterSleep(1400, 2200);
                    continue;
                }

                // Check if page reaches end of available records
                if (page * 10 >= totalFound) {
                    console.log(`\n🏁 [${target.name}] Reached end of available results (${totalFound} total). Resetting to page 1 for next cycle.`);
                    targetCursor.last_page = 1;
                    saveCursor(cursor);
                    break;
                }

                page++;
                targetCursor.last_page = page;
                saveCursor(cursor);
            } catch (err) {
                const errMsg = String(err.message || '');
                console.error(`\nError on ${target.name} page ${page}:`, errMsg);
                saveCursor(cursor);

                // 1. GeM HTTP 404 means empty/end of query results — reset target page to 1 & move on cleanly!
                if (/\b404\b/.test(errMsg)) {
                    if (!checkFrontPageFirst) {
                        targetCursor.last_page = 1;
                        saveCursor(cursor);
                    }
                    break;
                }

                // 2. Real WAF/Rate-Limit (403/429/503) -> Strict protective exponential cooldown (15m -> 30m -> 60m)
                if (/403|429|503|blocked|denied/i.test(errMsg)) {
                    consecutiveRateLimits++;
                    const backoffMin = Math.min(60, 15 * Math.pow(2, Math.max(0, consecutiveRateLimits - 1)));
                    console.warn(`🛡️ [WAF Rate-Limit Cooldown] Pausing GeM Awarded crawler for ${backoffMin} mins (status hits: ${consecutiveRateLimits})...`);
                    await new Promise(r => setTimeout(r, backoffMin * 60 * 1000));
                    await crawler.initSession().catch(() => {});
                    break;
                }

                // 3. Ordinary transient GeM session drop (Failed to fetch / HTTP 500 / Target closed):
                //    NEVER sleep 60 mins! Calm 8-12s pause + clean session refresh (90s cooloff only after 4 in a row)
                consecutiveTransientErrors++;
                if (consecutiveTransientErrors >= 4) {
                    console.warn(`⏳ [Transient Cooloff] 4 consecutive network hiccups. Resting 90s then refreshing clean session...`);
                    consecutiveTransientErrors = 0;
                    await new Promise(r => setTimeout(r, 90 * 1000));
                } else {
                    await jitterSleep(7000, 11000);
                }
                await crawler.initSession().catch(() => {});
                break;
            }

            await jitterSleep(1400, 2200);
        }

        console.log(`✅ [${target.name}] Pass complete. Added ${targetAdded} fresh awarded tenders (Current page cursor: ${targetCursor.last_page}).`);
        cursor.last_target_index = (tIdx + 1) % TARGETS.length;
        cursor.last_target_name = target.name;
        cursor.total_harvested = (cursor.total_harvested || 0) + targetAdded;
        saveCursor(cursor);

        // Polite pause between organization segments (3-5 seconds)
        await jitterSleep(3000, 5000);
    }

    console.log(`\n🎉 Full cycle of all ${TARGETS.length} organizations & states finished! Total added in this run: ${grandTotalAdded}. Starting next cycle...\n`);
    // Recursive loop for 24/7 continuous balanced harvesting (30s rest between full cycles)
    setTimeout(harvest, 30000);
}

// Start harvesting
harvest().catch(err => {
    console.error('Fatal Harvester Error:', err);
    setTimeout(harvest, 5000);
});
