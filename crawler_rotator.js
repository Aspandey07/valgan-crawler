/**
 * TradeOS Smart Continuous Live Crawler Rotator
 * 
 * Rotates between all 6 live crawler zones in round-robin shifts:
 * GeM Live Ongoing -> Bihar Nextenders -> Zone 1 -> Zone 2 -> Zone 3 -> Central Mass
 * 
 * Each crawler runs in its own clean child process for a dedicated window,
 * flushing new tenders to disk and completely releasing all RAM upon exit.
 * Prevents CPU exhaustion and memory leaks on 1-vCPU VPS.
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

// Resolve php_crawler_module directory
let CRAWLER_DIR = path.join(__dirname, 'tradeos2', 'tradeos2', 'php_crawler_module');
if (!fs.existsSync(CRAWLER_DIR)) {
    CRAWLER_DIR = path.join(__dirname, 'tradeos2', 'php_crawler_module');
}

const nodeModulesPath = path.join(CRAWLER_DIR, 'node_modules');

// 1-vCPU HOSTINGER LOW-CPU SAFE MODE ROTATION:
// Strictly 1 crawler process at a time (NEVER 2 Chrome instances concurrently!),
// spawned with Linux `nice -n 15` so `tradeos_web` always has top priority,
// and generous CPU cool-down pauses between Chrome shifts to keep sustained CPU < 25%.
const CRAWLERS = [
    { name: 'GeM Live Harvester', script: path.join(__dirname, 'gem_live_harvester.js'), durationMs: 3.5 * 60 * 1000, cooldownMs: 85 * 1000 },
    { name: 'GeM Live Deep PDF Enricher', script: path.join(__dirname, 'gem_live_deep_enricher.js'), durationMs: 3 * 60 * 1000, cooldownMs: 80 * 1000 },
    { name: 'All-India State NG-GePNIC JSON', script: path.join(__dirname, 'state_ng_gepnic_harvester.js'), durationMs: 90 * 1000, cooldownMs: 25 * 1000 },
    { name: 'GeM Awarded Harvester', script: path.join(__dirname, 'gem_state_awarded_harvester.js'), durationMs: 3.5 * 60 * 1000, cooldownMs: 85 * 1000 },
    { name: 'NIC Primary Public Feeds (eprocure/etenders)', script: path.join(__dirname, 'nic_primary_harvester.js'), durationMs: 75 * 1000, cooldownMs: 25 * 1000 },
    { name: 'GeM Live Harvester', script: path.join(__dirname, 'gem_live_harvester.js'), durationMs: 3.5 * 60 * 1000, cooldownMs: 85 * 1000 },
    { name: 'GeM Live Deep PDF Enricher', script: path.join(__dirname, 'gem_live_deep_enricher.js'), durationMs: 3 * 60 * 1000, cooldownMs: 80 * 1000 },
    { name: 'PSU Direct Portals (BHEL/GAIL/ISRO/SPMCIL/EIL/BPCL)', script: path.join(__dirname, 'psu_state_direct_harvester.js'), durationMs: 2.5 * 60 * 1000, cooldownMs: 30 * 1000 },
    { name: 'Bihar Live Nextenders', script: path.join(CRAWLER_DIR, 'bihar_crawler.js'), durationMs: 2 * 60 * 1000, cooldownMs: 75 * 1000 },
    { name: 'Awarded Value Enricher', script: path.join(__dirname, 'awarded_value_enricher.js'), durationMs: 2.5 * 60 * 1000, cooldownMs: 85 * 1000 }
];

// Legacy NIC State Zones (currently maintenance/CAPTCHA-gated): checked periodically every 8 full cycles (~75-90 mins)
const LEGACY_WATCHDOG_CRAWLERS = [
    { name: 'Zone 1 (East & NE Watchdog)', script: path.join(CRAWLER_DIR, 'auto_crawler_zone1.js'), durationMs: 90 * 1000 },
    { name: 'Zone 2 (North & Central Watchdog)', script: path.join(CRAWLER_DIR, 'auto_crawler_zone2.js'), durationMs: 90 * 1000 },
    { name: 'Zone 3 (South & West Watchdog)', script: path.join(CRAWLER_DIR, 'auto_crawler_zone3.js'), durationMs: 90 * 1000 }
];

const STATUS_FILE = path.join(__dirname, 'data', 'crawler_rotator_status.json');

let currentIndex = 0;
let activeChild = null;
let shiftStartTime = new Date().toISOString();
let lastProgressMessage = 'Initializing';

function persistRotatorStatus(extra = {}) {
    try {
        const payload = {
            status: 'RUNNING',
            engine: 'TradeOS Smart Continuous Live Crawler Rotator',
            mode: 'Autonomous 24/7 Round-Robin Rotator',
            current_crawler: CRAWLERS[currentIndex]?.name || 'Unknown',
            current_index: currentIndex,
            total_crawlers: CRAWLERS.length,
            shift_started_at: shiftStartTime,
            shift_duration_minutes: (CRAWLERS[currentIndex]?.durationMs || 300000) / 60000,
            next_scheduled_crawler: CRAWLERS[(currentIndex + 1) % CRAWLERS.length]?.name || 'GeM Live Harvester',
            last_heartbeat: new Date().toISOString(),
            last_progress: lastProgressMessage,
            ...extra
        };
        fs.writeFileSync(STATUS_FILE, JSON.stringify(payload, null, 2), 'utf8');
    } catch (e) {}
}

function log(msg) {
    console.log(`[ROTATOR ${new Date().toISOString().slice(11, 19)}] ${msg}`);
}

async function runShift(crawler) {
    shiftStartTime = new Date().toISOString();
    persistRotatorStatus({ status: 'RUNNING', last_progress: `Starting shift: ${crawler.name}` });

    if (!fs.existsSync(crawler.script)) {
        log(`⚠️ Script not found: ${crawler.script}, skipping to next.`);
        return;
    }

    log(`🚀 Starting Shift: ${crawler.name} (Window: ${crawler.durationMs / 60000} mins)`);

    return new Promise((resolve) => {
        const chromePath = process.platform === 'win32'
            ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
            : (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : '/usr/bin/chromium');

        // Run child crawlers with low CPU priority (`nice -n 15`) on Linux so tradeos_web stays snappy
        const spawnCmd = process.platform === 'linux' ? 'nice' : 'node';
        const spawnArgs = process.platform === 'linux'
            ? ['-n', '15', 'node', '--max-old-space-size=650', crawler.script]
            : ['--max-old-space-size=650', crawler.script];

        activeChild = spawn(spawnCmd, spawnArgs, {
            cwd: path.dirname(crawler.script),
            env: { 
                ...process.env, 
                PUPPETEER_EXECUTABLE_PATH: chromePath,
                NODE_PATH: nodeModulesPath
            }
        });

        let finished = false;

        activeChild.stdout.on('data', (d) => {
            const raw = d.toString();
            const lines = raw.split('\n');
            for (const l of lines) {
                const line = l.trim();
                if (!line) continue;
                if (line.includes('Result:') || line.includes('Found') || line.includes('Saved') || 
                    line.includes('New Tenders') || line.includes('Page') || line.includes('Cycle') || 
                    line.includes('Session Start') || line.includes('DB Initialized') || line.includes('Harvesting:') ||
                    line.includes('Flushing') || line.includes('Success!') || line.includes('LIVE_OK') || line.includes('Finished in') ||
                    line.includes('GeM Ongoing:') || line.includes('Starting Slice') || line.includes('Cooldown') ||
                    line.includes('Enriched') || line.includes('Deep-Enrich') || line.includes('Batch done')) {
                    const cleanMsg = line.slice(0, 140);
                    lastProgressMessage = `[${crawler.name}] ${cleanMsg}`;
                    persistRotatorStatus({ last_progress: lastProgressMessage });
                    log(`[${crawler.name}] ${cleanMsg}`);
                }
            }
        });

        activeChild.stderr.on('data', (d) => {
            const errLine = d.toString().trim();
            if (!errLine.includes('DevTools') && !errLine.includes('DeprecationWarning')) {
                log(`⚠️ [${crawler.name} ERR] ${errLine.slice(0, 120)}`);
            }
        });

        function killChildTree(child) {
            if (!child || !child.pid) return;
            try {
                if (process.platform === 'win32') {
                    spawn('taskkill', ['/pid', child.pid, '/f', '/t']);
                } else {
                    // Kill entire descendant tree including any grandchild headless chrome processes
                    spawn('sh', ['-c', `pkill -9 -P ${child.pid} 2>/dev/null || true; pkill -9 -f "chrome.*--headless" 2>/dev/null || true; rm -rf /tmp/gem_live_prof_* /tmp/gem_awarded_prof_* /tmp/gem_live_enricher_prof_* /tmp/gem_bid_*.pdf 2>/dev/null || true`]);
                    try { child.kill('SIGKILL'); } catch(e){}
                }
            } catch(e) {}
        }

        // Window timeout: graceful handoff to next crawler
        const timer = setTimeout(() => {
            if (!finished && activeChild) {
                log(`⏱️ Shift complete for ${crawler.name}. Handing over to next crawler...`);
                try {
                    activeChild.kill('SIGINT');
                    setTimeout(() => {
                        killChildTree(activeChild);
                    }, 3000);
                } catch(e){}
            }
        }, crawler.durationMs);

        activeChild.on('close', (code) => {
            finished = true;
            clearTimeout(timer);
            killChildTree(activeChild);
            activeChild = null;
            log(`✅ ${crawler.name} shift ended (Code: ${code}). Memory freed.`);
            resolve();
        });
    });
}

async function startRotation() {
    log(`================================================================`);
    log(`🔄 TradeOS Continuous Rotating Crawler Engine Started`);
    log(`🛡️ 1-vCPU Safe Mode Active: Single-process shifts to keep RAM & CPU free`);
    log(`================================================================`);

    let completedFullCycles = 0;
    while (true) {
        const crawler = CRAWLERS[currentIndex];
        try {
            await runShift(crawler);
        } catch (err) {
            log(`💥 Error during ${crawler.name} shift: ${err.message}`);
        }

        currentIndex = (currentIndex + 1) % CRAWLERS.length;

        // Every 4 full cycles (~2 hrs), auto-archive & remove expired tenders safely (zero write races!)
        if (currentIndex === 0) {
            completedFullCycles++;
            if (completedFullCycles % 4 === 0) {
                log(`🧹 Running Automatic Active Tender Expiry Cleaner (Cycle #${completedFullCycles})...`);
                try {
                    await runShift({
                        name: 'Active Expiry Cleaner',
                        script: path.join(__dirname, 'active_expiry_cleaner.js'),
                        durationMs: 2 * 60 * 1000
                    });
                } catch (e) {}
            }
            if (completedFullCycles % 8 === 0) {
                log(`🔍 Periodic Legacy NIC Zone Watchdog (Cycle #${completedFullCycles})...`);
                for (const w of LEGACY_WATCHDOG_CRAWLERS) {
                    try { await runShift(w); } catch (e) {}
                    await new Promise(r => setTimeout(r, 3000));
                }
            }
        }

        const pauseMs = Number(crawler.cooldownMs) || 45 * 1000;
        persistRotatorStatus({ status: 'COOLDOWN', last_progress: `Low-CPU breathing pause (${Math.round(pauseMs / 1000)}s) before ${CRAWLERS[currentIndex]?.name}` });
        log(`💤 Low-CPU Safe Mode breathing pause (${Math.round(pauseMs / 1000)}s) to keep Hostinger CPU usage low...`);
        await new Promise(r => setTimeout(r, pauseMs));
    }
}

// Handle termination signals
process.on('SIGTERM', () => {
    log('Stopping rotator...');
    if (activeChild) activeChild.kill('SIGKILL');
    process.exit(0);
});

process.on('SIGINT', () => {
    log('Stopping rotator...');
    if (activeChild) activeChild.kill('SIGKILL');
    process.exit(0);
});

startRotation();
