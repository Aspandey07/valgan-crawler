<!DOCTYPE html>
<html lang="en">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Tender AI - Test Chat</title>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600&display=swap" rel="stylesheet">
    <style>
        :root {
            --primary: #6366f1;
            --primary-dark: #4f46e5;
            --bg: #0f172a;
            --surface: #1e293b;
            --text: #f8fafc;
            --text-muted: #94a3b8;
            --accent: #10b981;
            --danger: #ef4444;
            --glass: rgba(30, 41, 59, 0.7);
        }

        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
            font-family: 'Inter', sans-serif;
        }

        body {
            background: var(--bg);
            color: var(--text);
            display: flex;
            flex-direction: column;
            height: 100vh;
            overflow: hidden;
        }

        #app {
            display: flex;
            flex-direction: column;
            max-width: 1000px;
            margin: 0 auto;
            width: 100%;
            height: 100%;
            border-left: 1px solid rgba(255, 255, 255, 0.05);
            border-right: 1px solid rgba(255, 255, 255, 0.05);
            background: rgba(15, 23, 42, 0.8);
            backdrop-filter: blur(20px);
        }

        header {
            padding: 1.5rem 2rem;
            border-bottom: 1px solid rgba(255, 255, 255, 0.05);
            display: flex;
            justify-content: space-between;
            align-items: center;
        }

        .status-container {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            font-size: 0.875rem;
            color: var(--text-muted);
        }

        .status-dot {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background: var(--accent);
            box-shadow: 0 0 10px var(--accent);
        }

        #logout-btn {
            background: rgba(239, 68, 68, 0.1);
            color: var(--danger);
            border: 1px solid rgba(239, 68, 68, 0.2);
            padding: 0.5rem 1rem;
            border-radius: 6px;
            font-size: 0.8rem;
            cursor: pointer;
            transition: all 0.2s;
            display: none;
            /* hidden by default */
        }

        #logout-btn:hover {
            background: rgba(239, 68, 68, 0.2);
            color: white;
        }

        /* Login Modal Styles */
        .modal-overlay {
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background: rgba(0, 0, 0, 0.8);
            backdrop-filter: blur(5px);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 1000;
        }

        .modal-content {
            background: var(--surface);
            padding: 2.5rem;
            border-radius: 12px;
            border: 1px solid rgba(255, 255, 255, 0.1);
            width: 100%;
            max-width: 400px;
            box-shadow: 0 20px 40px rgba(0, 0, 0, 0.5);
        }

        .modal-title {
            font-size: 1.5rem;
            font-weight: 600;
            margin-bottom: 1.5rem;
            text-align: center;
            color: white;
        }

        .form-group {
            margin-bottom: 1.25rem;
        }

        .form-group label {
            display: block;
            font-size: 0.8rem;
            color: var(--text-muted);
            margin-bottom: 0.5rem;
        }

        .form-input {
            width: 100%;
            background: rgba(0, 0, 0, 0.2);
            border: 1px solid rgba(255, 255, 255, 0.1);
            color: white;
            padding: 0.75rem 1rem;
            border-radius: 6px;
            font-size: 0.9rem;
            outline: none;
            transition: border-color 0.2s;
        }

        .form-input:focus {
            border-color: var(--primary);
        }

        .login-btn {
            width: 100%;
            background: var(--primary);
            color: white;
            border: none;
            padding: 0.8rem;
            border-radius: 6px;
            font-weight: 500;
            cursor: pointer;
            transition: background 0.2s;
            margin-top: 0.5rem;
        }

        .login-btn:hover {
            background: var(--primary-dark);
        }

        .error-msg {
            color: var(--danger);
            font-size: 0.8rem;
            margin-top: 0.5rem;
            text-align: center;
            display: none;
        }

        #chat-window {
            flex: 1;
            overflow-y: auto;
            padding: 2rem;
            display: flex;
            flex-direction: column;
            gap: 1.5rem;
            scrollbar-width: thin;
        }

        #chat-window::-webkit-scrollbar {
            width: 6px;
        }

        #chat-window::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.1);
            border-radius: 10px;
        }

        .message {
            max-width: 90%;
            padding: 1rem 1.25rem;
            border-radius: 1.25rem;
            position: relative;
            line-height: 1.5;
            animation: fadeIn 0.3s ease-out;
            font-size: 0.95rem;
        }

        @keyframes fadeIn {
            from {
                opacity: 0;
                transform: translateY(10px);
            }

            to {
                opacity: 1;
                transform: translateY(0);
            }
        }

        .message.user {
            align-self: flex-end;
            background: linear-gradient(135deg, var(--primary), var(--primary-dark));
            border-bottom-right-radius: 0.25rem;
            box-shadow: 0 4px 15px rgba(99, 102, 241, 0.2);
        }

        .message.assistant {
            align-self: flex-start;
            background: var(--surface);
            border-bottom-left-radius: 0.25rem;
            border: 1px solid rgba(255, 255, 255, 0.05);
        }

        .message.system {
            align-self: center;
            background: rgba(255, 255, 255, 0.05);
            font-size: 0.75rem;
            color: var(--text-muted);
            border-radius: 2rem;
            padding: 0.4rem 1rem;
        }

        #input-area {
            padding: 1.5rem 2rem;
            background: var(--bg);
            border-top: 1px solid rgba(255, 255, 255, 0.05);
        }

        .input-wrapper {
            display: flex;
            gap: 0.75rem;
            align-items: center;
            background: var(--surface);
            padding: 0.5rem;
            border-radius: 1rem;
            border: 1px solid rgba(255, 255, 255, 0.1);
            transition: all 0.2s;
        }

        .input-wrapper:focus-within {
            border-color: var(--primary);
            box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.2);
        }

        #message-input {
            flex: 1;
            background: transparent;
            border: none;
            color: white;
            padding: 0.5rem 1rem;
            outline: none;
            font-size: 1rem;
        }

        .action-btn {
            background: transparent;
            border: none;
            color: var(--text-muted);
            cursor: pointer;
            padding: 0.5rem;
            border-radius: 0.5rem;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: all 0.2s;
        }

        .action-btn:hover {
            color: white;
            background: rgba(255, 255, 255, 0.05);
        }

        .action-btn.send {
            background: var(--primary);
            color: white;
            padding: 0.6rem;
            border-radius: 0.75rem;
        }

        .action-btn.send:hover {
            background: var(--primary-dark);
            transform: scale(1.05);
        }

        .action-btn:disabled {
            opacity: 0.3;
            cursor: not-allowed;
        }

        #file-btn.uploaded {
            color: var(--accent);
        }

        .typing-indicator {
            display: flex;
            gap: 4px;
            padding: 1rem 1.25rem;
            background: var(--surface);
            border-radius: 1.25rem;
            border-bottom-left-radius: 0.25rem;
            width: fit-content;
            margin-top: 1rem;
        }

        .typing-dot {
            width: 6px;
            height: 6px;
            background: var(--text-muted);
            border-radius: 50%;
            animation: bounce 1.4s infinite ease-in-out both;
        }

        .typing-dot:nth-child(1) {
            animation-delay: -0.32s;
        }

        .typing-dot:nth-child(2) {
            animation-delay: -0.16s;
        }

        @keyframes bounce {

            0%,
            80%,
            100% {
                transform: scale(0);
            }

            40% {
                transform: scale(1.0);
            }
        }

        .file-preview {
            font-size: 0.75rem;
            color: var(--accent);
            margin-bottom: 0.5rem;
            padding-left: 3rem;
            display: none;
        }

        #file-input {
            display: none;
        }

        /* BOQ Table Styles */
        .boq-wrapper {
            max-width: 95%;
            align-self: center;
            background: var(--surface);
            padding: 0;
            border-radius: 12px;
            overflow: hidden;
            border: 1px solid rgba(255, 255, 255, 0.1);
            margin: 1rem 0;
            animation: fadeIn 0.4s ease-out;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.3);
        }

        .boq-header {
            padding: 1.2rem 1.5rem;
            background: rgba(0, 0, 0, 0.2);
            border-bottom: 1px solid rgba(255, 255, 255, 0.05);
            display: flex;
            justify-content: space-between;
            align-items: center;
        }

        .boq-header h3 {
            font-size: 1.05rem;
            font-weight: 600;
            margin: 0;
            color: var(--text);
            letter-spacing: -0.01em;
        }

        .boq-badge {
            background: linear-gradient(135deg, var(--primary), var(--primary-dark));
            color: white;
            font-size: 0.75rem;
            padding: 0.3rem 0.8rem;
            border-radius: 2rem;
            font-weight: 600;
            box-shadow: 0 2px 10px rgba(99, 102, 241, 0.3);
        }

        .table-responsive {
            overflow-x: auto;
        }

        .boq-table {
            width: 100%;
            border-collapse: collapse;
            text-align: left;
        }

        .boq-table th {
            padding: 1rem 1.5rem;
            background: rgba(255, 255, 255, 0.015);
            font-size: 0.75rem;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            color: var(--text-muted);
            border-bottom: 1px solid rgba(255, 255, 255, 0.05);
            font-weight: 600;
        }

        .boq-table td {
            padding: 1rem 1.5rem;
            border-bottom: 1px solid rgba(255, 255, 255, 0.02);
            font-size: 0.9rem;
            color: var(--text);
            vertical-align: top;
        }

        .boq-table tr:last-child td {
            border-bottom: none;
        }

        .boq-table tr:hover td {
            background: rgba(255, 255, 255, 0.03);
        }

        .conf-badge {
            padding: 0.3rem 0.6rem;
            border-radius: 6px;
            font-size: 0.75rem;
            font-weight: 600;
            display: inline-block;
        }

        .badge-high {
            background: rgba(16, 185, 129, 0.15);
            color: #10b981;
            border: 1px solid rgba(16, 185, 129, 0.2);
        }

        .badge-medium {
            background: rgba(245, 158, 11, 0.15);
            color: #f59e0b;
            border: 1px solid rgba(245, 158, 11, 0.2);
        }

        .badge-low {
            background: rgba(239, 68, 68, 0.15);
            color: #ef4444;
            border: 1px solid rgba(239, 68, 68, 0.2);
        }

        .unmapped {
            color: #ef4444;
            font-style: italic;
            font-size: 0.85rem;
        }

        .source-badge {
            font-size: 0.7rem;
            padding: 2px 6px;
            border-radius: 4px;
            text-transform: uppercase;
            font-weight: 700;
            display: inline-flex;
            align-items: center;
            gap: 4px;
        }

        .source-direct {
            background: rgba(59, 130, 246, 0.1);
            color: #60a5fa;
            border: 1px solid rgba(59, 130, 246, 0.2);
        }

        .source-ocr {
            background: rgba(139, 92, 246, 0.1);
            color: #a78bfa;
            border: 1px solid rgba(139, 92, 246, 0.2);
        }

        .source-inferred {
            background: rgba(236, 72, 153, 0.1);
            color: #f472b6;
            border: 1px solid rgba(236, 72, 153, 0.2);
        }

        .warning-pill {
            display: flex;
            align-items: center;
            gap: 4px;
            color: #fbbf24;
            font-size: 0.75rem;
            margin-top: 4px;
            background: rgba(251, 191, 36, 0.1);
            padding: 2px 8px;
            border-radius: 12px;
            width: fit-content;
        }

        .tender-meta {
            display: flex;
            gap: 1rem;
            margin-bottom: 0.5rem;
            font-size: 0.8rem;
        }

        .meta-item {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            background: rgba(255, 255, 255, 0.05);
            padding: 0.25rem 0.75rem;
            border-radius: 4px;
            color: var(--text-muted);
        }

        .supplier-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
            gap: 0.75rem;
            margin-top: 0.5rem;
        }

        .supplier-card {
            background: rgba(15, 23, 42, 0.6);
            border: 1px solid rgba(255, 255, 255, 0.1);
            border-radius: 8px;
            padding: 0.75rem;
            display: flex;
            flex-direction: column;
            gap: 0.5rem;
            position: relative;
            overflow: hidden;
        }

        .supplier-card.ai-fallback {
            border-color: rgba(251, 191, 36, 0.4);
            background: linear-gradient(145deg, rgba(251, 191, 36, 0.05) 0%, rgba(15, 23, 42, 0.6) 100%);
        }

        .supplier-header {
            font-weight: 600;
            font-size: 0.85rem;
            color: #e2e8f0;
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
        }

        .supplier-details {
            font-size: 0.75rem;
            color: var(--text-muted);
            display: flex;
            flex-direction: column;
            gap: 0.25rem;
        }

        .supplier-price {
            color: #10b981;
            font-weight: 600;
            font-size: 0.8rem;
        }

        .supplier-action {
            margin-top: auto;
            padding-top: 0.5rem;
            border-top: 1px solid rgba(255, 255, 255, 0.05);
        }

        .supplier-btn {
            width: 100%;
            background: rgba(99, 102, 241, 0.1);
            color: #818cf8;
            border: 1px solid rgba(99, 102, 241, 0.2);
            padding: 0.25rem 0;
            border-radius: 4px;
            font-size: 0.7rem;
            cursor: pointer;
            transition: all 0.2s;
        }

        .supplier-btn:hover {
            background: rgba(99, 102, 241, 0.2);
            color: white;
        }

        /* RFQ Module CSS */
        .rfq-badge-status {
            padding: 2px 8px;
            border-radius: 12px;
            font-size: 0.7rem;
            font-weight: 600;
            text-transform: uppercase;
        }
        .rfq-status-draft { background: rgba(148, 163, 184, 0.15); color: #94a3b8; }
        .rfq-status-sent { background: rgba(59, 130, 246, 0.15); color: #60a5fa; }
        .rfq-status-closed { background: rgba(16, 185, 129, 0.15); color: #10b981; }

        .rfq-card {
            background: rgba(255, 255, 255, 0.02);
            border: 1px solid rgba(255, 255, 255, 0.05);
            border-radius: 8px;
            padding: 1rem;
            margin-bottom: 0.75rem;
            transition: all 0.2s;
        }
        .rfq-card:hover {
            border-color: rgba(99, 102, 241, 0.3);
            background: rgba(255, 255, 255, 0.04);
        }

        .comparison-table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 1rem;
            font-size: 0.85rem;
        }
        .comparison-table th {
            background: rgba(255, 255, 255, 0.05);
            color: #60a5fa;
            text-align: left;
            padding: 10px;
            border-bottom: 2px solid rgba(255, 255, 255, 0.1);
        }
        .comparison-table td {
            padding: 10px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.05);
            color: #e2e8f0;
        }
    </style>
    <script src="https://js.pusher.com/8.2.0/pusher.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/laravel-echo@1.16.1/dist/echo.iife.js"></script>
</head>

<body>

    <div id="app">
        <header>
            <div class="title-group">
                <h2 style="font-weight: 600; font-size: 1.25rem; letter-spacing: -0.025em;">Tender AI <span
                        style="font-weight: 300; opacity: 0.5;">Assistant</span></h2>
            </div>
            <div class="status-container">
                <button id="rfq-dashboard-btn" onclick="toggleRfqDashboard()" style="background: rgba(99, 102, 241, 0.15); color: #818cf8; border: 1px solid rgba(99, 102, 241, 0.3); padding: 0.4rem 0.8rem; border-radius: 6px; font-size: 0.8rem; cursor: pointer; margin-right: 10px; display: none;">RFQ Dashboard</button>
                <button id="logout-btn">Logout</button>
                <div class="status-dot"></div>
                <span>Server Online</span>
            </div>
        </header>

    <!-- RFQ Floating Selection Bar -->
    <div id="rfq-float-bar" style="position: fixed; bottom: 85px; left: 50%; transform: translateX(-50%); background: #1e293b; border: 1px solid #6366f1; padding: 12px 24px; border-radius: 50px; display: none; align-items: center; gap: 16px; z-index: 100; box-shadow: 0 10px 25px rgba(0,0,0,0.5);">
        <span id="rfq-selection-summary" style="font-size: 0.85rem; color: #f8fafc; font-weight: 500;">0 items & 0 suppliers selected</span>
        <button onclick="openCreateRfqModal()" style="background: #6366f1; color: white; border: none; padding: 6px 16px; border-radius: 20px; font-weight: 600; cursor: pointer; transition: all 0.2s;">Create RFQ</button>
    </div>

    <!-- RFQ Creation Modal -->
    <div id="rfq-modal" class="modal-overlay" style="display: none;">
        <div class="modal-content" style="max-width: 500px; max-height: 90vh; overflow-y: auto;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem;">
                <div class="modal-title" style="margin:0;">Create RFQ</div>
                <button onclick="closeRfqModal()" style="background:none; border:none; color:#94a3b8; font-size:1.5rem; cursor:pointer;">&times;</button>
            </div>
            <div class="form-group">
                <label>Project / Tender Name</label>
                <input type="text" id="rfq-project-name" class="form-input" placeholder="e.g. PLC Procurement Tender">
            </div>
            <div class="form-group">
                <label>Project Location</label>
                <input type="text" id="rfq-location" class="form-input" placeholder="e.g. Indore, MP">
            </div>
            <div class="form-group">
                <label>Response Deadline</label>
                <input type="datetime-local" id="rfq-deadline" class="form-input">
            </div>
            <div class="form-group">
                <label>Notes / Remarks for Suppliers</label>
                <textarea id="rfq-notes" class="form-input" rows="3" placeholder="Please quote best price and terms."></textarea>
            </div>
            <button class="login-btn" onclick="submitCreateRfq()">Dispatch RFQ</button>
        </div>
    </div>

    <!-- RFQ Dashboard Sidebar Panel -->
    <div id="rfq-dashboard-panel" style="position: fixed; top: 0; right: -550px; width: 500px; height: 100%; background: #0f172a; border-left: 1px solid rgba(255,255,255,0.05); z-index: 999; transition: right 0.3s ease; display: flex; flex-direction: column; box-shadow: -10px 0 30px rgba(0,0,0,0.5);">
        <div style="padding: 1.5rem; border-bottom: 1px solid rgba(255,255,255,0.05); display: flex; justify-content: space-between; align-items: center;">
            <h3 style="color: white; margin: 0; font-size: 1.2rem;">Marketplace Dashboard</h3>
            <button onclick="toggleRfqDashboard()" style="background: none; border: none; color: #94a3b8; font-size: 1.5rem; cursor: pointer;">&times;</button>
        </div>
        <div style="display: flex; border-bottom: 1px solid rgba(255,255,255,0.05);">
            <button onclick="switchDashboardTab('rfq')" id="tab-btn-rfq" style="flex:1; background:none; border:none; color:white; border-bottom:2px solid #6366f1; padding:12px; font-weight:600; cursor:pointer; font-size:0.85rem;">RFQ Dispatches</button>
            <button onclick="switchDashboardTab('subcontract')" id="tab-btn-subcontract" style="flex:1; background:none; border:none; color:var(--text-muted); padding:12px; font-weight:600; cursor:pointer; font-size:0.85rem;">Subcontract Opportunities</button>
        </div>
        
        <!-- RFQ Tab Content -->
        <div id="rfq-tab-container" style="flex: 1; overflow-y: auto; padding: 1.5rem; display: flex; flex-direction: column; gap: 0.75rem;">
            <div id="rfq-list-container" style="display: flex; flex-direction: column; gap: 0.75rem;">
                <div style="color: var(--text-muted); font-size: 0.85rem; text-align: center; margin-top: 2rem;">No RFQs created yet.</div>
            </div>
        </div>

        <!-- Subcontract Tab Content -->
        <div id="subcontract-tab-container" style="flex: 1; overflow-y: auto; padding: 1.5rem; display: none; flex-direction: column; gap: 0.75rem;">
            <div id="subcontract-list-container" style="display: flex; flex-direction: column; gap: 0.75rem;">
                <div style="color: var(--text-muted); font-size: 0.85rem; text-align: center; margin-top: 2rem;">No subcontractor opportunities posted yet.</div>
            </div>
        </div>
    </div>

    <!-- Quote Comparison Modal -->
    <div id="comparison-modal" class="modal-overlay" style="display: none; z-index: 1001;">
        <div class="modal-content" style="max-width: 800px; width: 90%; max-height: 90vh; overflow-y: auto; background: #0f172a;">
            <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid rgba(255,255,255,0.05); padding-bottom: 1rem; margin-bottom: 1.5rem;">
                <h3 style="color: white; margin: 0; font-size: 1.25rem;">RFQ Comparison & Recommendation</h3>
                <button onclick="closeComparisonModal()" style="background: none; border: none; color: #94a3b8; font-size: 1.5rem; cursor: pointer;">&times;</button>
            </div>
            <div id="comparison-body" style="color: #cbd5e1; font-size: 0.9rem;">
                <!-- Filled dynamically by quote comparison service response -->
            </div>
        </div>
    </div>

    <!-- Subcontract Opportunity Modal -->
    <div id="subcontract-modal" class="modal-overlay" style="display: none; z-index: 1001;">
        <div class="modal-content" style="max-width: 500px; max-height: 90vh; overflow-y: auto; background: #0f172a;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem;">
                <div class="modal-title" style="margin:0; color:white;">Create Subcontract Requirement</div>
                <button onclick="closeSubcontractModal()" style="background:none; border:none; color:#94a3b8; font-size:1.5rem; cursor:pointer;">&times;</button>
            </div>
            <div class="form-group">
                <label>Opportunity Title</label>
                <input type="text" id="sub-title" class="form-input" placeholder="e.g. Electrification of Block A">
            </div>
            <div class="form-group">
                <label>Work Type / Category</label>
                <input type="text" id="sub-work-type" class="form-input" placeholder="e.g. Electrical">
            </div>
            <div class="form-group">
                <label>Location</label>
                <input type="text" id="sub-location" class="form-input" placeholder="e.g. Delhi NCR">
            </div>
            <div class="form-group">
                <label>Estimated Value (INR)</label>
                <input type="number" id="sub-value" class="form-input" placeholder="e.g. 5000000">
            </div>
            <div class="form-group">
                <label>Duration (in Months)</label>
                <input type="number" id="sub-duration" class="form-input" placeholder="e.g. 6">
            </div>
            <div class="form-group">
                <label>Scope Description</label>
                <textarea id="sub-description" class="form-input" rows="3" placeholder="Detailed scope specification..."></textarea>
            </div>
            <button class="login-btn" onclick="submitCreateSubcontractOpportunity()">Post Opportunity</button>
        </div>
    </div>

        <!-- Login Modal -->
        <div id="login-modal" class="modal-overlay">
            <div class="modal-content">
                <div class="modal-title">Authentication Required</div>
                <div class="form-group">
                    <label>Email Address</label>
                    <input type="email" id="login-email" class="form-input" placeholder="admin@example.com">
                </div>
                <div class="form-group">
                    <label>Password</label>
                    <input type="password" id="login-password" class="form-input" placeholder="••••••••">
                </div>
                <button id="submit-login-btn" class="login-btn">Sign In</button>
                <div id="login-error" class="error-msg">Invalid credentials.</div>
            </div>
        </div>

        <div id="chat-window">
            <div class="message system">Session started. Ready for your tenders.</div>
        </div>

        <div id="input-area">
            <div id="file-preview" class="file-preview">Selected: <span id="file-name"></span></div>
            <div class="input-wrapper">
                <input type="file" id="file-input">
                <button class="action-btn" id="file-btn" title="Add attachment">
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none"
                        stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path
                            d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.51a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                    </svg>
                </button>
                <input type="text" id="message-input" placeholder="Message assistant..." autocomplete="off">
                <button class="action-btn send" id="send-btn">
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none"
                        stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                        <line x1="22" y1="2" x2="11" y2="13"></line>
                        <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
                    </svg>
                </button>
            </div>
        </div>
    </div>

    <script>
        window.Pusher = Pusher;
        const chatWindow = document.getElementById('chat-window');
        const messageInput = document.getElementById('message-input');
        const sendBtn = document.getElementById('send-btn');
        const fileBtn = document.getElementById('file-btn');
        const fileInput = document.getElementById('file-input');
        const filePreview = document.getElementById('file-preview');
        const fileNameSpan = document.getElementById('file-name');

        // Auth Elements
        const loginModal = document.getElementById('login-modal');
        const loginEmail = document.getElementById('login-email');
        const loginPassword = document.getElementById('login-password');
        const submitLoginBtn = document.getElementById('submit-login-btn');
        const loginError = document.getElementById('login-error');
        const logoutBtn = document.getElementById('logout-btn');

        let conversationId = null;
        let fileUploadedInThisSession = false;
        let jwtToken = localStorage.getItem('jwt_token');

        let echoInstance = null;
        let currentTenderChannel = null;

        function initEcho(token) {
            if (echoInstance) return;

            echoInstance = new Echo({
                broadcaster: 'reverb',
                key: '{{ env("REVERB_APP_KEY") }}',
                wsHost: window.location.hostname || '127.0.0.1',
                wsPort: {{ env("REVERB_PORT", 8080) }},
                wssPort: {{ env("REVERB_PORT", 8080) }},
                forceTLS: false,
                disableStats: true,
                enabledTransports: ['ws', 'wss'],
                authEndpoint: '/api/broadcasting/auth',
                auth: {
                    headers: {
                        Authorization: 'Bearer ' + token,
                    }
                }
            });
            console.log('Echo initialized');
        }

        // Auth Flow Logic
        if (jwtToken) {
            loginModal.style.display = 'none';
            logoutBtn.style.display = 'block';
            document.getElementById('rfq-dashboard-btn').style.display = 'block';
            initEcho(jwtToken);
        } else {
            loginModal.style.display = 'flex';
        }

        submitLoginBtn.onclick = async () => {
            loginError.style.display = 'none';
            submitLoginBtn.disabled = true;
            submitLoginBtn.innerText = 'Signing In...';

            try {
                const response = await fetch('/api/v1/auth/login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                    body: JSON.stringify({ email: loginEmail.value, password: loginPassword.value })
                });

                const data = await response.json();

                if (response.ok && data.access_token) {
                    jwtToken = data.access_token;
                    localStorage.setItem('jwt_token', jwtToken);
                    loginModal.style.display = 'none';
                    logoutBtn.style.display = 'block';
                    document.getElementById('rfq-dashboard-btn').style.display = 'block';
                    initEcho(jwtToken);
                } else {
                    loginError.innerText = data.error || data.message || 'Invalid credentials.';
                    loginError.style.display = 'block';
                }
            } catch (e) {
                loginError.innerText = 'Connection error. Check server.';
                loginError.style.display = 'block';
            } finally {
                submitLoginBtn.disabled = false;
                submitLoginBtn.innerText = 'Sign In';
            }
        };

        logoutBtn.onclick = () => {
            localStorage.removeItem('jwt_token');
            window.location.reload();
        };

        function renderMarkdown(text) {
            if (!text) return '';

            // Bypass parsing if already premium HTML parsed by backend
            const trimmed = text.trim();
            if (trimmed.startsWith('<table') || trimmed.includes('<tr style="') || trimmed.includes('style="width:100%;') || trimmed.includes('<li style="')) {
                return text;
            }

            let html = text;
            const lines = html.split('\n');
            let inTable = false;
            let tableRows = [];
            let resultLines = [];

            for (let i = 0; i < lines.length; i++) {
                let line = lines[i].trim();
                if (line.startsWith('|') && line.endsWith('|')) {
                    if (!inTable) {
                        inTable = true;
                        tableRows = [];
                    }
                    if (line.match(/^\|[\s\-\:|]+\|$/)) {
                        continue;
                    }
                    let cells = line.split('|').map(c => c.trim());
                    cells = cells.slice(1, cells.length - 1);
                    tableRows.push(cells);
                } else {
                    if (inTable) {
                        let tableHtml = '<table style="width:100%; border-collapse:collapse; margin:1rem 0; border: 1px solid rgba(255,255,255,0.1); border-radius:6px; overflow:hidden; font-size:0.85rem;">';
                        tableRows.forEach((row, idx) => {
                            let isHeader = idx === 0;
                            let cellTag = isHeader ? 'th' : 'td';
                            let rowStyle = isHeader
                                ? 'background:rgba(255,255,255,0.08); font-weight:bold; color:var(--primary); text-align:left; padding:8px 12px; border-bottom:2px solid rgba(255,255,255,0.15);'
                                : 'padding:8px 12px; border-bottom:1px solid rgba(255,255,255,0.05); color:var(--text);';

                            tableHtml += `<tr style="${idx % 2 === 1 && !isHeader ? 'background:rgba(255,255,255,0.02);' : ''}">`;
                            row.forEach(cell => {
                                let cellContent = cell.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
                                tableHtml += `<${cellTag} style="${rowStyle}">${cellContent}</${cellTag}>`;
                            });
                            tableHtml += '</tr>';
                        });
                        tableHtml += '</table>';
                        resultLines.push(tableHtml);
                        inTable = false;
                    }

                    // Strip out key details that are not specified or not mentioned
                    let lowerLine = line.toLowerCase();
                    if (lowerLine.includes('not specified') || lowerLine.includes('not mentioned') || lowerLine.includes('n/a') || lowerLine.includes('not disclosed') || lowerLine.includes('not available')) {
                        if (line.startsWith('- ') || line.startsWith('* ') || line.startsWith('### ') || line.startsWith('## ') || line.startsWith('# ')) {
                            continue;
                        }
                    }

                    if (line.startsWith('### ')) {
                        let content = line.substring(4).trim();
                        resultLines.push(`<h3 style="color:#60a5fa; margin-top:1.25rem; margin-bottom:0.5rem; font-weight:600; font-size:1rem;">${content}</h3>`);
                    } else if (line.startsWith('## ')) {
                        let content = line.substring(3).trim();
                        resultLines.push(`<h2 style="color:#3b82f6; margin-top:1.5rem; margin-bottom:0.75rem; font-weight:600; font-size:1.15rem;">${content}</h2>`);
                    } else if (line.startsWith('# ')) {
                        let content = line.substring(2).trim();
                        resultLines.push(`<h1 style="color:#3b82f6; margin-top:1.75rem; margin-bottom:1rem; font-weight:600; font-size:1.35rem;">${content}</h1>`);
                    } else if (line.startsWith('- ') || line.startsWith('* ')) {
                        let content = line.substring(2).trim();
                        resultLines.push(`<li style="margin-left: 1.5rem; margin-bottom: 0.25rem; list-style-type: disc;">${content}</li>`);
                    } else if (line.match(/^\d+\.\s/)) {
                        let content = line.replace(/^\d+\.\s/, '').trim();
                        resultLines.push(`<li style="margin-left: 1.5rem; margin-bottom: 0.25rem; list-style-type: decimal;">${content}</li>`);
                    } else {
                        resultLines.push(line);
                    }
                }
            }

            if (inTable) {
                let tableHtml = '<table style="width:100%; border-collapse:collapse; margin:1rem 0; border: 1px solid rgba(255,255,255,0.1); border-radius:6px; overflow:hidden; font-size:0.85rem;">';
                tableRows.forEach((row, idx) => {
                    let isHeader = idx === 0;
                    let cellTag = isHeader ? 'th' : 'td';
                    let rowStyle = isHeader
                        ? 'background:rgba(255,255,255,0.08); font-weight:bold; color:var(--primary); text-align:left; padding:8px 12px; border-bottom:2px solid rgba(255,255,255,0.15);'
                        : 'padding:8px 12px; border-bottom:1px solid rgba(255,255,255,0.05); color:var(--text);';

                    tableHtml += `<tr style="${idx % 2 === 1 && !isHeader ? 'background:rgba(255,255,255,0.02);' : ''}">`;
                    row.forEach(cell => {
                        let cellContent = cell.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
                        tableHtml += `<${cellTag} style="${rowStyle}">${cellContent}</${cellTag}>`;
                    });
                    tableHtml += '</tr>';
                });
                tableHtml += '</table>';
                resultLines.push(tableHtml);
            }

            html = resultLines.join('\n');
            html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
            html = html.replace(/\n/g, '<br>');

            return html;
        }

        function appendMessage(role, content, isRawHtml = false) {
            const div = document.createElement('div');
            div.className = `message ${role}`;

            if (isRawHtml) {
                div.innerHTML = content;
            } else {
                div.innerHTML = content.replace(/\n/g, '<br>').replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
            }

            chatWindow.appendChild(div);
            chatWindow.scrollTop = chatWindow.scrollHeight;
            return div;
        }

        function showTyping() {
            const div = document.createElement('div');
            div.id = 'typing';
            div.className = 'typing-indicator';
            div.innerHTML = '<div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div>';
            chatWindow.appendChild(div);
            chatWindow.scrollTop = chatWindow.scrollHeight;
        }

        function removeTyping() {
            const el = document.getElementById('typing');
            if (el) el.remove();
        }

        fileBtn.onclick = () => {
            if (!fileUploadedInThisSession) fileInput.click();
        };

        fileInput.onchange = (e) => {
            if (e.target.files.length > 0) {
                filePreview.style.display = 'block';
                fileNameSpan.innerText = e.target.files[0].name;
            }
        };

        async function sendMessage() {
            const message = messageInput.value.trim();
            const file = fileInput.files[0];

            if (!message && !file) return;
            if (!jwtToken) {
                loginModal.style.display = 'flex';
                return;
            }

            if (file) {
                window.fastTrackRendered = false;
                window.fastTrackRenderNode = null;
            }

            // Disable UI
            sendBtn.disabled = true;
            messageInput.disabled = true;

            // Optimistic UI
            if (message) appendMessage('user', message);
            else if (file) appendMessage('user', `Uploaded: ${file.name}`);

            showTyping();

            const formData = new FormData();
            if (message) formData.append('message', message);
            if (file) formData.append('file', file);
            if (conversationId) formData.append('conversation_id', conversationId);

            let shouldEnableInput = true;

            try {
                const response = await fetch('/api/v1/chat', {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${jwtToken}`,
                        'Accept': 'application/json'
                    },
                    body: formData
                });

                const data = await response.json();
                removeTyping();

                if (response.ok || response.status === 202) {
                    conversationId = data.conversation_id;

                    if (data.status === 'processing') {
                        shouldEnableInput = false;
                        appendMessage('assistant', `<span style="color:var(--accent)">${data.message}</span>`, true);

                        const msgDiv = document.createElement('div');
                        msgDiv.className = 'message assistant';
                        msgDiv.innerHTML = `
                            <div class="pipeline-progress-container" style="display:flex; flex-direction:column; gap:8px;">
                                <div class="progress-status" style="color: #60a5fa; font-weight:500;">Pipeline Progress: Initiating...</div>
                                <div class="progress-timer" style="color: var(--text-muted); font-size: 0.8rem;">Processing for 0s...</div>
                                <div class="progress-estimate" style="color: #fbbf24; font-size: 0.8rem; display:none;"></div>
                            </div>
                        `;
                        chatWindow.appendChild(msgDiv);
                        chatWindow.scrollTop = chatWindow.scrollHeight;

                        let isCompleted = false;
                        let startTime = Date.now();

                        const updateTimer = () => {
                            if (isCompleted) return;
                            const totalSeconds = Math.floor((Date.now() - startTime) / 1000);
                            const h = Math.floor(totalSeconds / 3600);
                            const m = Math.floor((totalSeconds % 3600) / 60);
                            const s = totalSeconds % 60;

                            let timeDisplay = '';
                            if (h > 0) {
                                timeDisplay = `${h}h ${m}m ${s}s`;
                            } else if (m > 0) {
                                timeDisplay = `${m}m ${s}s`;
                            } else {
                                timeDisplay = `${s}s`;
                            }

                            const timerEl = msgDiv.querySelector('.progress-timer');
                            if (timerEl) timerEl.innerText = `Processing for ${timeDisplay}...`;

                            // Simple estimate logic
                            const estimateEl = msgDiv.querySelector('.progress-estimate');
                            if (estimateEl && window.currentTotalPages) {
                                estimateEl.style.display = 'block';
                                let estMinutes = Math.ceil(window.currentTotalPages * 0.15); // ~10 sec per page avg
                                if (window.currentTotalPages > 20) {
                                    estimateEl.innerText = `Large tender detected (${window.currentTotalPages} pages). Estimated time: ${estMinutes}-${estMinutes + 2} minutes.`;
                                } else {
                                    estimateEl.innerText = `Estimated remaining: ${Math.max(1, estMinutes)} minute(s).`;
                                }
                            }
                        };
                        let timerInterval = setInterval(updateTimer, 1000);

                        if (echoInstance && data.tender_id) {
                            if (currentTenderChannel) echoInstance.leave('tender.' + data.tender_id);

                            currentTenderChannel = echoInstance.private('tender.' + data.tender_id)
                                .listen('TenderProcessingUpdated', (e) => {
                                    console.log("Pipeline Update:", e);
                                    if (isCompleted) return;

                                    if (e.data && e.data.total_pages) {
                                        window.currentTotalPages = e.data.total_pages;
                                    }

                                    const statusEl = msgDiv.querySelector('.progress-status');
                                    if (statusEl) statusEl.innerHTML = `Pipeline Progress: ${e.message}`;

                                    if (e.status === 'completed') {
                                        isCompleted = true;
                                        clearInterval(timerInterval);
                                        if (statusEl) statusEl.innerHTML = `<span style="color: #10b981;">Pipeline Progress: Completed!</span>`;
                                        fetchCompletedTender(data.tender_id);
                                        sendBtn.disabled = false;
                                        messageInput.disabled = false;
                                    } else if (e.status === 'failed') {
                                        isCompleted = true;
                                        clearInterval(timerInterval);
                                        if (statusEl) statusEl.innerHTML = `<span style="color: #ef4444;">Pipeline Progress: Failed. Check logs.</span>`;
                                        sendBtn.disabled = false;
                                        messageInput.disabled = false;

                                        // Re-enable file upload on failure so user can try again
                                        fileUploadedInThisSession = false;
                                        fileBtn.disabled = false;
                                        fileBtn.classList.remove('uploaded');
                                    } else if (!window.fastTrackRendered) {
                                        // Quick check/fetch to see if fast track summary has been generated
                                        fetch(`/api/v1/tender/${data.tender_id}`, {
                                            headers: {
                                                'Authorization': `Bearer ${jwtToken}`,
                                                'Accept': 'application/json'
                                            }
                                        }).then(res => res.json()).then(pollData => {
                                            if (pollData.tender && pollData.tender.tender_summary && !window.fastTrackRendered) {
                                                window.fastTrackRendered = true;
                                                const statusEl = msgDiv.querySelector('.progress-status');
                                                if (statusEl) statusEl.innerHTML = `Pipeline Progress: Fast Track Summary ready! Deep extraction in progress...`;
                                                window.fastTrackRenderNode = handleCompletedTenderData(pollData, "", true, true);
                                            }
                                        }).catch(err => console.error("Echo fast track fetch error:", err));
                                    }
                                });
                        }

                        // Fallback Polling Mechanism (Re-enabled due to Docker/Network issues)
                        const pollInterval = setInterval(async () => {
                            if (isCompleted) {
                                clearInterval(pollInterval);
                                return;
                            }
                            try {
                                const response = await fetch(`/api/v1/tender/${data.tender_id}`, {
                                    method: 'GET',
                                    headers: {
                                        'Authorization': `Bearer ${jwtToken}`,
                                        'Accept': 'application/json'
                                    }
                                });
                                const pollData = await response.json();
                                if (response.ok && pollData.tender) {
                                    const statusEl = msgDiv.querySelector('.progress-status');

                                    if (pollData.tender.total_pages) {
                                        window.currentTotalPages = pollData.tender.total_pages;
                                    }

                                    if (pollData.tender.tender_summary && !window.fastTrackRendered) {
                                        window.fastTrackRendered = true;
                                        if (statusEl) statusEl.innerHTML = `Pipeline Progress: Fast Track Summary ready! Deep extraction in progress...`;
                                        window.fastTrackRenderNode = handleCompletedTenderData(pollData, "", true, true);
                                    } else if (pollData.tender.pipeline_status === 'completed' && !isCompleted) {
                                        isCompleted = true;
                                        clearInterval(pollInterval);
                                        clearInterval(timerInterval);
                                        if (statusEl) statusEl.innerHTML = `<span style="color: #10b981;">Pipeline Progress: Completed! (Via Polling)</span>`;
                                        if (window.fastTrackRenderNode) {
                                            window.fastTrackRenderNode.remove();
                                            window.fastTrackRenderNode = null;
                                        }
                                        handleCompletedTenderData(pollData, "", true);
                                        sendBtn.disabled = false;
                                        messageInput.disabled = false;
                                    } else if (pollData.tender.processing_status === 'failed' && !isCompleted) {
                                        isCompleted = true;
                                        clearInterval(pollInterval);
                                        clearInterval(timerInterval);
                                        if (statusEl) statusEl.innerHTML = `<span style="color: #ef4444;">Pipeline Progress: Failed. Check logs.</span>`;
                                        sendBtn.disabled = false;
                                        messageInput.disabled = false;

                                        // Re-enable file upload
                                        fileUploadedInThisSession = false;
                                        fileBtn.disabled = false;
                                        fileBtn.classList.remove('uploaded');
                                    }
                                }
                            } catch (e) {
                                console.error("Polling error:", e);
                            }
                        }, 10000); // Poll every 10 seconds
                    } else {
                        handleCompletedTenderData(data, message, !!file);
                    }

                    if (file) {
                        const isImg = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|tiff)$/i.test(file.name);
                        if (!isImg) {
                            fileUploadedInThisSession = true;
                            fileBtn.disabled = true;
                            fileBtn.classList.add('uploaded');
                        }
                        filePreview.style.display = 'none';
                        fileInput.value = '';
                    }
                } else {
                    appendMessage('system', `<span style="color:var(--danger)">Error: ${data.message || 'Unknown error'}</span>`);

                    // Re-enable file upload
                    fileUploadedInThisSession = false;
                    fileBtn.disabled = false;
                    fileBtn.classList.remove('uploaded');
                }
            } catch (err) {
                removeTyping();
                appendMessage('system', `<span style="color:var(--danger)">Connection failed. Check console.</span>`);
                console.error(err);
                shouldEnableInput = true;

                // Re-enable file upload
                fileUploadedInThisSession = false;
                fileBtn.disabled = false;
                fileBtn.classList.remove('uploaded');
            } finally {
                if (typeof shouldEnableInput !== 'undefined' && shouldEnableInput) {
                    sendBtn.disabled = false;
                    messageInput.disabled = false;
                }
                messageInput.value = '';
                messageInput.focus();
            }
        }

        async function fetchCompletedTender(tenderId) {
            appendMessage('system', 'Refreshing tender data...', true);

            try {
                const response = await fetch(`/api/v1/tender/${tenderId}`, {
                    method: 'GET',
                    headers: {
                        'Authorization': `Bearer ${jwtToken}`,
                        'Accept': 'application/json'
                    }
                });

                const data = await response.json();

                if (response.ok) {
                    if (window.fastTrackRenderNode) {
                        window.fastTrackRenderNode.remove();
                        window.fastTrackRenderNode = null;
                    }
                    handleCompletedTenderData(data, "", true);
                } else {
                    appendMessage('system', `<span style="color:var(--danger)">Error fetching tender: ${data.error || 'Unknown error'}</span>`);
                }
            } catch (err) {
                console.error(err);
                appendMessage('system', `<span style="color:var(--danger)">Failed to load completed tender data.</span>`);
            }
        }

        function handleCompletedTenderData(data, message, isNewUpload, isFastTrack = false) {
            if (data.type === 'image_analysis') {
                let assistantResponseHtml = data.assistant_message
                    ? data.assistant_message.replace(/\n/g, '<br>').replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
                    : '';

                let imageHtml = '';
                if (data.image_url) {
                    imageHtml = `
                        <div style="margin-top: 1rem; margin-bottom: 1.5rem; text-align: center;">
                            <img src="${data.image_url}" alt="Uploaded Material" style="max-width: 100%; max-height: 300px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.1); box-shadow: 0 4px 20px rgba(0,0,0,0.3);">
                        </div>
                    `;
                }

                let analysisHtml = '';
                if (data.analysis && data.analysis.is_valid) {
                    const analysis = data.analysis;
                    
                    let oemsHtml = '';
                    if (analysis.suggested_oems && analysis.suggested_oems.length > 0) {
                        oemsHtml = analysis.suggested_oems.map(o => `<span class="source-badge source-direct" style="margin-right: 5px; margin-bottom: 5px; display: inline-block;">${o}</span>`).join('');
                    } else {
                        oemsHtml = '<span style="color: var(--text-muted);">None suggested</span>';
                    }

                    let equivsHtml = '';
                    if (analysis.equivalent_materials && analysis.equivalent_materials.length > 0) {
                        equivsHtml = analysis.equivalent_materials.map(e => `<span class="source-badge source-ocr" style="margin-right: 5px; margin-bottom: 5px; display: inline-block;">${e}</span>`).join('');
                    } else {
                        equivsHtml = '<span style="color: var(--text-muted);">None suggested</span>';
                    }

                    let supplierCardsHtml = '<div class="supplier-grid" style="margin-top: 1rem;">';
                    if (analysis.suppliers && analysis.suppliers.length > 0) {
                        analysis.suppliers.forEach(s => {
                            if (s.is_fallback) {
                                supplierCardsHtml += `
                                    <div class="supplier-card ai-fallback">
                                        <div class="supplier-header">
                                            <span style="color: #fbbf24; font-size: 0.85rem;">${s.supplier_name}</span>
                                        </div>
                                        <div class="supplier-details">
                                            <span style="background: rgba(251,191,36,0.1); color: #fbbf24; border: 1px solid rgba(251,191,36,0.2); padding: 2px 6px; border-radius: 4px; font-size: 0.65rem;">AI Fallback</span>
                                        </div>
                                    </div>
                                `;
                            } else {
                                supplierCardsHtml += `
                                    <div class="supplier-card">
                                        <div class="supplier-header">
                                            <span style="color: white; font-size: 0.85rem; font-weight: 600;">${s.supplier_name}</span>
                                        </div>
                                        <div class="supplier-details" style="font-size: 0.75rem; padding-top: 6px;">
                                            <div>📍 City: ${s.city || 'India'}</div>
                                            <div style="font-size: 0.85rem; color: #10b981; font-weight: bold; margin-top: 4px;">Price: ₹${s.price || 'N/A'}</div>
                                            <div style="color: var(--text-muted); font-size: 0.7rem; margin-top: 2px;">Delivery: ${s.delivery_time_days || 'N/A'} days</div>
                                            <div style="margin-top: 6px; border-top: 1px solid rgba(255,255,255,0.05); padding-top: 4px; color: #cbd5e1;">
                                                👤 ${s.contact_person || 'N/A'} <br>
                                                📞 ${s.contact_phone || 'N/A'}
                                            </div>
                                        </div>
                                    </div>
                                `;
                            }
                        });
                    }
                    supplierCardsHtml += '</div>';

                    analysisHtml = `
                        <div style="margin-top: 1.5rem; background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.05); border-radius: 8px; padding: 1.25rem;">
                            <h4 style="margin: 0 0 1rem 0; color: #60a5fa; border-bottom: 1px solid rgba(255,255,255,0.05); padding-bottom: 0.5rem; font-size: 1rem;">📋 Product Details</h4>
                            <div style="font-size: 0.9rem; margin-bottom: 0.75rem;"><strong>Product Name:</strong> <span style="color: white;">${analysis.detected_product}</span></div>
                            <div style="font-size: 0.9rem; margin-bottom: 0.75rem;"><strong>Category:</strong> <span style="color: white;">${analysis.detected_category}</span></div>
                            
                            <div style="margin-bottom: 0.75rem;">
                                <strong>Suggested OEMs:</strong>
                                <div style="margin-top: 5px;">${oemsHtml}</div>
                            </div>
                            
                            <div style="margin-bottom: 1rem;">
                                <strong>Equivalent Materials:</strong>
                                <div style="margin-top: 5px;">${equivsHtml}</div>
                            </div>

                            <h4 style="margin: 1.5rem 0 0.75rem 0; color: #34d399; font-size: 0.95rem;">🏬 Suggested Suppliers</h4>
                            ${supplierCardsHtml}
                        </div>
                    `;
                }

                if (data.user_message) {
                    appendMessage('user', data.user_message);
                }
                appendMessage('assistant', imageHtml + assistantResponseHtml + analysisHtml);
                return null;
            }

            let assistantResponseHtml = data.assistant_message
                ? data.assistant_message.replace(/\n/g, '<br>').replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
                : '';

            const userAskedDetails = message && (
                message.toLowerCase().includes('boq') ||
                message.toLowerCase().includes('bill of quantit') ||
                message.toLowerCase().includes('table') ||
                message.toLowerCase().includes('supplier') ||
                message.toLowerCase().includes('matching') ||
                message.toLowerCase().includes('vendor')
            );

            if ((isNewUpload || userAskedDetails) && data.tender) {
                window.activeTenderId = data.tender.id;
                window.activeTenderName = data.tender.tender_name;
                window.activeTenderLocation = data.tender.project_location || '';
                let tablesHtml = '<div style="margin-top: 1.5rem; width: 100%; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 1rem;">';

                // Show tender level metadata
                const sourceLabel = data.tender.extraction_source === 'ocr_google_doc_ai' ? 'OCR ANALYZED' : 'DIRECT PDF TEXT';
                const sourceClass = data.tender.extraction_source === 'ocr_google_doc_ai' ? 'source-ocr' : 'source-direct';

                let costDisplay = data.tender.estimated_project_cost_display;
                const isStillProcessing = data.tender.pipeline_status === 'processing' || data.tender.pipeline_status === 'pending';

                // Avoid showing 0.0 during processing
                if (isStillProcessing && (!costDisplay || costDisplay.includes('₹0.00') || costDisplay.includes('₹0'))) {
                    costDisplay = 'Cost Estimation: <span style="color:var(--accent); font-weight:normal;">Processing...</span>';
                }

                tablesHtml += `
                    <div class="tender-meta">
                        <div class="meta-item">
                            <span class="source-badge ${sourceClass}">${sourceLabel}</span>
                        </div>
                        ${data.tender.extraction_warnings && data.tender.extraction_warnings.length > 0 ?
                        `<div class="meta-item" style="color: #fbbf24;">
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
                                ${data.tender.extraction_warnings.length} extraction warnings
                            </div>` : ''}
                        ${costDisplay ?
                        `<div class="meta-item" style="color: #10b981; font-weight: bold; border-color: #10b98140; background: rgba(16, 185, 129, 0.1);">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                                ${costDisplay}
                            </div>` : ''}
                    </div>
                `;

                if (data.tender.tender_summary) {
                    tablesHtml += `
                        <div style="margin-bottom: 1.5rem; padding: 1rem; background: rgba(255,255,255,0.05); border-radius: 8px; border-left: 4px solid var(--primary);">
                            <h4 style="margin: 0 0 0.5rem 0; font-size: 1rem; color: var(--primary);">Tender Summary</h4>
                            <div style="margin: 0; font-size: 0.9rem; line-height: 1.5; color: var(--text);">${renderMarkdown(data.tender.tender_summary)}</div>
                        </div>
                    `;
                }

                if (data.tender.risk_flags && data.tender.risk_flags.length > 0) {
                    tablesHtml += `
                        <div style="margin-bottom: 1.5rem; padding: 1rem; background: rgba(239, 68, 68, 0.05); border-radius: 8px; border-left: 4px solid var(--danger);">
                            <h4 style="margin: 0 0 0.5rem 0; font-size: 1rem; color: var(--danger);">Contextual Risk Flags</h4>
                            <ul style="margin: 0; padding-left: 1.5rem; font-size: 0.9rem; color: var(--text);">
                                ${data.tender.risk_flags.map(risk => `<li style="margin-bottom: 0.25rem;">${risk}</li>`).join('')}
                            </ul>
                        </div>
                    `;
                }

                const isPipelineRunning = data.tender.pipeline_status === 'processing' || data.tender.pipeline_status === 'pending' || data.tender.pipeline_status === 'processing_boq';
                const isPipelineFailed = data.tender.pipeline_status === 'failed';

                if (isPipelineFailed) {
                    tablesHtml += `
                        <div style="padding: 1rem; background: rgba(239, 68, 68, 0.1); border-radius: 8px; border: 1px solid rgba(239, 68, 68, 0.2); margin-bottom: 1.5rem; display: flex; align-items: center; gap: 12px;">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                            <div>
                                <h4 style="color: #ef4444; margin: 0; font-size: 0.95rem;">Partial Analysis (Deep Extraction Failed)</h4>
                                <p style="color: #94a3b8; font-size: 0.8rem; margin: 2px 0 0 0;">Fast summary generated, but detailed BOQ extraction failed.</p>
                            </div>
                        </div>
                    `;
                }

                if (data.tender.boq_items && data.tender.boq_items.length > 0) {
                    tablesHtml += generateBoqTableHtml('Extracted BOQ Items', data.tender.boq_items, false);
                    tablesHtml += generateSupplierSectionHtml('Procurement & Supplier Suggestions', data.tender.boq_items);
                    tablesHtml += generateSubcontractorSectionHtml('Subcontractor Match Suggestions', data.tender.boq_items);
                }

                if (data.tender.recommended_items && data.tender.recommended_items.length > 0) {
                    tablesHtml += generateBoqTableHtml('AI Recommended Items', data.tender.recommended_items, true);
                    tablesHtml += generateSupplierSectionHtml('Recommended Items Suppliers', data.tender.recommended_items);
                }

                tablesHtml += '</div>';
                assistantResponseHtml += tablesHtml;
            }

            const msgNode = appendMessage('assistant', assistantResponseHtml, true);
            return msgNode;
        }

        sendBtn.onclick = sendMessage;
        messageInput.onkeypress = (e) => {
            if (e.key === 'Enter') sendMessage();
        };

        function generateBoqTableHtml(title, items, isRecommended) {
            let tableHtml = `
            <div class="boq-wrapper" style="margin: 0 0 1.5rem 0; max-width: 100%; border: 1px solid rgba(255,255,255,0.05); background: rgba(0,0,0,0.15); box-shadow: none;">
                <div class="boq-header" style="background: ${isRecommended ? 'rgba(236,72,153,0.05)' : 'transparent'};">
                    <h3 style="color: ${isRecommended ? '#f472b6' : 'white'};">${title}</h3>
                    <span class="boq-badge" style="background: ${isRecommended ? 'linear-gradient(135deg, #ec4899, #be185d)' : 'linear-gradient(135deg, var(--primary), var(--primary-dark))'};">${items.length} Items</span>
                </div>
                <div class="table-responsive">
                    <table class="boq-table">
                        <thead>
                            <tr>
                                <th style="width: 40px; text-align: center;">Select</th>
                                <th>Item Details</th>
                                <th>Type</th>
                                <th>Details</th>
                                <th>Estimated Price (INR)</th>
                                <th>Source</th>
                            </tr>
                        </thead>
                        <tbody>
            `;

            items.forEach(item => {
                let priceHtml = '';
                if (item.pricing_label === 'Verified Price') {
                    priceHtml = `<span class="conf-badge badge-high" style="font-size: 0.8rem;">Verified Price</span>`;
                } else if (item.pricing_label === 'Estimated Range') {
                    priceHtml = `<span class="conf-badge badge-medium" style="font-size: 0.8rem;">Estimated Range</span>`;
                } else if (item.pricing_label === 'Bidder to quote' || item.pricing_label === 'Price not determined') {
                    priceHtml = `<span class="conf-badge badge-low" style="font-size: 0.8rem; background: rgba(239, 68, 68, 0.15); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.2);">${item.pricing_label}</span>`;
                } else {
                    priceHtml = `<span class="conf-badge badge-low" style="font-size: 0.8rem;">Price to be Calculated</span>`;
                }

                let unitPriceText = '';
                if (item.unit_price_range) {
                    if (item.unit_price_range.startsWith('Rate:')) {
                        unitPriceText = `<div style="margin-top: 6px; font-size: 0.8rem; color: #fbbf24;">${item.unit_price_range}</div>`;
                    } else if (item.unit_price_range.includes('Price not available')) {
                        unitPriceText = `<div style="margin-top: 6px; font-size: 0.8rem; color: #ef4444; font-weight: 500;">${item.unit_price_range}</div>`;
                    } else {
                        unitPriceText = `<div style="margin-top: 6px; font-size: 0.8rem; color: #e2e8f0;">Unit: ${item.unit_price_range}</div>`;
                    }
                }

                let totalCostText = '';
                if (item.total_cost_range) {
                    if (item.total_cost_range === 'Bidder to quote') {
                        totalCostText = `<div style="margin-top: 2px; color: #fbbf24; font-weight: 600; font-size: 0.85rem;">Total: ${item.total_cost_range}</div>`;
                    } else if (item.total_cost_range.includes('Price not available')) {
                        totalCostText = `<div style="margin-top: 2px; color: #ef4444; font-weight: 600; font-size: 0.85rem;">Total: ${item.total_cost_range}</div>`;
                    } else {
                        totalCostText = `<div style="margin-top: 2px; color: #10b981; font-weight: 600; font-size: 0.85rem;">Total: ${item.total_cost_range}</div>`;
                    }
                }

                let priceColumn = `
                    ${priceHtml}
                    ${unitPriceText}
                    ${totalCostText}
                `;

                let materialText = item.material_price
                    ? `<div style="color: #10b981; font-weight: 500; font-size: 0.8rem; margin-top: 4px;">Mapped: ${item.material_price.material_name}</div>`
                    : `<div class="unmapped" style="font-size: 0.75rem; margin-top: 4px; color: #94a3b8;">${item.mapping_label || 'Not mapped in database'}</div>`;

                let typeText = item.category ? item.category.toUpperCase() : (item.item_type ? item.item_type.toUpperCase() : 'MATERIAL');
                let typeColor = (item.category || item.item_type) === 'activity' ? '#3b82f6' : ((item.category || item.item_type) === 'equipment' ? '#8b5cf6' : '#6b7280');

                // Generate Warnings HTML
                let warningsHtml = '';
                if (item.item_warnings && Array.isArray(item.item_warnings) && item.item_warnings.length > 0) {
                    item.item_warnings.forEach(w => {
                        warningsHtml += `<div class="warning-pill"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>${w}</div>`;
                    });
                }

                // Generate Material Intelligence HTML
                let intelHtml = '';
                if (item.item_category || item.oem_mapping || (item.alternative_products && item.alternative_products.length > 0) || item.material_intelligence) {
                    const isValidString = (val) => val && val !== 'null' && val !== 'N/A' && val !== 'Not specified' && val !== 'not specified';
                    let catText = isValidString(item.item_category) ? `<span style="background: rgba(16,185,129,0.1); color: #10b981; padding: 2px 6px; border-radius: 4px; font-size: 0.75rem; font-weight: 600; display: inline-block; margin-bottom: 4px;">Category: ${item.item_category}</span>` : '';
                    let oemText = isValidString(item.oem_mapping) ? `<div style="margin-top: 4px; font-size: 0.75rem; color: #e2e8f0;"><strong>Approved OEMs:</strong> ${item.oem_mapping}</div>` : '';
                    
                    let altText = '';
                    if (item.alternative_products && item.alternative_products.length > 0) {
                        let altItems = item.alternative_products.map(p => {
                            if (typeof p === 'object' && p !== null) {
                                let name = p.name || '';
                                let oem = p.oem ? ` by ${p.oem}` : '';
                                let score = p.similarity_score ? ` (${p.similarity_score}% Match)` : '';
                                return `${name}${oem}${score}`;
                            }
                            return p;
                        });
                        let validAlts = altItems.filter(p => isValidString(p));
                        if (validAlts.length > 0) {
                            altText = `<div style="margin-top: 4px; font-size: 0.75rem; color: #a78bfa;"><strong>Alternative Products:</strong> ${validAlts.join(', ')}</div>`;
                        }
                    }

                    let intelText = isValidString(item.material_intelligence) ? `<div style="margin-top: 4px; font-size: 0.75rem; color: #fbbf24; font-style: italic;"><strong>Material Intel:</strong> ${item.material_intelligence}</div>` : '';
                    
                    if (catText || oemText || altText || intelText) {
                        intelHtml = `
                            <div style="margin-top: 8px; padding: 8px; border-radius: 6px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.05); text-align: left;">
                                ${catText}
                                ${oemText}
                                ${altText}
                                ${intelText}
                            </div>
                        `;
                    }
                }

                // Generate Suppliers HTML
                const src = (item.source_type || 'direct').toLowerCase();
                const srcLabel = src === 'ocr' ? 'OCR' : (src === 'ai_inferred' ? 'Inferred' : 'Direct');
                const srcClass = src === 'ocr' ? 'source-ocr' : (src === 'ai_inferred' ? 'source-inferred' : 'source-direct');

                tableHtml += `
                        <tr>
                            <td style="text-align: center; vertical-align: middle;">
                                <input type="checkbox" class="boq-select-checkbox" data-id="${item.id || ''}" data-name="${item.item_name}" data-qty="${item.quantity || 1}" data-unit="${item.unit || 'Piece'}" style="width: 16px; height: 16px; cursor: pointer;">
                            </td>
                            <td style="max-width: 250px;">
                                <div style="font-weight: 500; color: white;">${item.item_name}</div>
                                ${materialText}
                            </td>
                            <td style="font-size: 0.75rem;"><span style="color: ${typeColor}; background: rgba(255,255,255,0.05); padding: 2px 6px; border-radius: 4px; border: 1px solid ${typeColor}40;">${typeText}</span></td>
                            <td style="font-size: 0.85rem;">
                                <div style="font-weight: 500; font-size: 0.9rem;">${item.quantity || '-'} <span style="color: var(--text-muted); font-weight:normal;">${item.unit || ''}</span></div>
                                <div style="color: var(--text-muted); font-size: 0.75rem; margin-top: 2px; max-height: 100px; overflow: auto;">${item.description || ''}</div>
                                ${warningsHtml}
                                ${intelHtml}
                            </td>
                            <td>${priceColumn}</td>
                            <td><span class="source-badge ${srcClass}">${srcLabel}</span></td>
                        </tr>
                `;
            });

            tableHtml += `
                    </tbody>
                </table>
            </div>
            `;

            return tableHtml;
        }

        function generateSupplierSectionHtml(title, items) {
            let sectionHtml = '';
            let hasSuppliers = false;
            let materialCount = 0;

            let gridHtml = '<div class="supplier-grid" style="margin-bottom: 2rem;">';

            items.forEach(item => {
                const isMaterial = (item.category || item.item_type || 'material') === 'material';
                if (isMaterial) {
                    materialCount++;
                    if (item.supplier_suggestions && item.supplier_suggestions.length > 0) {
                        hasSuppliers = true;
                        item.supplier_suggestions.forEach(s => {
                            if (s.is_relation) {
                                let sourcesHtml = (s.sources && Array.isArray(s.sources)) 
                                    ? s.sources.map(src => `<span style="background: rgba(255,255,255,0.08); color: #cbd5e1; border: 1px solid rgba(255,255,255,0.1); padding: 2px 4px; border-radius: 3px; font-size: 0.6rem; margin-right: 4px;">${src}</span>`).join('') 
                                    : '';
                                
                                let oemHtml = s.matched_oem 
                                    ? `<div style="margin-top: 4px; font-size: 0.75rem; color: #60a5fa;"><strong>Matched OEM:</strong> ${s.matched_oem}</div>` 
                                    : '';

                                let ratingHtml = s.rating 
                                    ? `<span style="background: rgba(251, 191, 36, 0.1); color: #fbbf24; padding: 2px 6px; border-radius: 4px; font-size: 0.65rem; font-weight: 600; display: inline-block; margin-left: 8px;">★ ${s.rating}</span>` 
                                    : '';

                                let yearsHtml = s.years_in_business 
                                    ? `<div style="font-size: 0.7rem; color: #94a3b8; margin-top: 2px;">Est. ${s.years_in_business} years in business</div>` 
                                    : '';

                                let contactHtml = '';
                                if (s.phone || s.website) {
                                    contactHtml += `<div style="margin-top: 6px; border-top: 1px solid rgba(255,255,255,0.05); padding-top: 4px; font-size: 0.7rem; color: #a3e635; display:flex; flex-direction:column; gap:2px;">`;
                                    if (s.phone) contactHtml += `<span>📞 ${s.phone}</span>`;
                                    if (s.website) contactHtml += `<span>🌐 <a href="http://${s.website.replace(/^https?:\/\//i, '')}" target="_blank" style="color:#a3e635; text-decoration:underline;">${s.website}</a></span>`;
                                    contactHtml += `</div>`;
                                }

                                gridHtml += `
                                    <div class="supplier-card" style="border: 1px solid rgba(16,185,129,0.15); background: rgba(16,185,129,0.02); display:flex; flex-direction:column; justify-content:space-between; min-height: 200px;">
                                        <div>
                                            <div class="supplier-header" style="display:flex; justify-content:space-between; align-items:center; width:100%;">
                                                <div style="display:flex; align-items:center; gap:6px; overflow:hidden;">
                                                    <input type="checkbox" class="supplier-select-checkbox" data-name="${s.supplier_name}" data-location="${s.city || s.location || 'India'}" data-oem="${s.matched_oem || ''}" data-rating="${s.rating || ''}" style="width: 14px; height: 14px; cursor: pointer; flex-shrink:0;">
                                                    <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight:600; font-size:0.9rem;" title="${s.supplier_name}">${s.supplier_name}</span>
                                                </div>
                                                ${ratingHtml}
                                            </div>
                                            <div class="supplier-details" style="padding-top:6px;">
                                                <div style="display:flex; align-items:center; justify-content:space-between; width:100%; margin-bottom:4px;">
                                                    <div style="display:flex; align-items:center; gap:4px; font-size:0.75rem; color:#e2e8f0;">
                                                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                                                        ${s.city || s.location || 'India'}
                                                    </div>
                                                    <span style="background: rgba(16,185,129,0.15); color: #10b981; border: 1px solid rgba(16,185,129,0.3); padding: 2px 6px; border-radius: 4px; font-size: 0.65rem; font-weight: 600;">Score: ${s.score}%</span>
                                                </div>
                                                ${oemHtml}
                                                ${yearsHtml}
                                                <div style="margin-top: 6px; font-size: 0.75rem; color: #94a3b8;">
                                                    <strong>Sources:</strong> ${sourcesHtml}
                                                </div>
                                                ${contactHtml}
                                            </div>
                                        </div>
                                        <div class="supplier-action" style="margin-top: 10px;">
                                            <button class="supplier-btn" style="width:100%;" onclick="alert('Contact feature coming soon!')">Request Quote</button>
                                        </div>
                                    </div>
                                `;
                            } else if (s.is_fallback) {
                                gridHtml += `
                                    <div class="supplier-card ai-fallback">
                                        <div class="supplier-header" style="display:flex; align-items:center; gap:6px;">
                                            <input type="checkbox" class="supplier-select-checkbox" data-name="${s.supplier_name}" data-location="India" data-oem="" data-rating="3.5" style="width: 14px; height: 14px; cursor: pointer; flex-shrink:0;">
                                            <span style="color: #fbbf24; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 0.85rem;" title="${s.supplier_name}">${s.supplier_name}</span>
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fbbf24" stroke-width="2" style="margin-left:auto; flex-shrink:0;"><path d="M12 2v20"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                                        </div>
                                        <div class="supplier-details">
                                            <div style="margin-bottom: 6px;"><span style="background: rgba(251, 191, 36, 0.1); color: #fbbf24; border: 1px solid rgba(251, 191, 36, 0.2); padding: 2px 6px; border-radius: 4px; font-size: 0.65rem; font-weight: 500;">AI Fallback Suggestion</span></div>
                                            <div style="color: #cbd5e1; margin-top: 4px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 4px;">For: ${item.item_name}</div>
                                        </div>
                                    </div>
                                `;
                            } else {
                                gridHtml += `
                                    <div class="supplier-card">
                                        <div class="supplier-header" style="display:flex; align-items:center; gap:6px;">
                                            <input type="checkbox" class="supplier-select-checkbox" data-name="${s.supplier_name}" data-location="${s.city || 'India'}" data-oem="" data-rating="4.0" style="width: 14px; height: 14px; cursor: pointer; flex-shrink:0;">
                                            <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 0.85rem;" title="${s.supplier_name}">${s.supplier_name}</span>
                                        </div>
                                        <div class="supplier-details">
                                            <div style="margin-bottom: 6px;"><span style="background: rgba(16, 185, 129, 0.1); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.2); padding: 2px 6px; border-radius: 4px; font-size: 0.65rem; font-weight: 500;">Database Match</span></div>
                                            <div style="display:flex; align-items:center; gap:4px; margin-top: 4px;">
                                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                                                ${s.city || 'India'}
                                            </div>
                                            <div class="supplier-price">₹${s.price || 'N/A'}</div>
                                            <div style="color: #cbd5e1; margin-top: 4px; border-top: 1px solid rgba(255,255,255,0.05); padding-top: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${item.item_name}">For: ${item.item_name}</div>
                                        </div>
                                        <div class="supplier-action">
                                            <button class="supplier-btn" onclick="alert('Contact feature coming soon!')">Request Quote</button>
                                        </div>
                                    </div>
                                `;
                            }
                        });
                    } else {
                        hasSuppliers = true;
                        gridHtml += `
                            <div class="supplier-card" style="border-color: #ef444440; background: rgba(239, 68, 68, 0.05); display: flex; flex-direction: column; justify-content: center; align-items: center; padding: 1.5rem;">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2" style="margin-bottom: 8px;"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                                <div style="color: #ef4444; font-weight: 500; font-size: 0.9rem; margin-bottom: 4px;">No Supplier Found</div>
                                <div style="color: var(--text-muted); font-size: 0.75rem; text-align: center;">Not available in database for:<br><strong style="color: #ef4444;">${item.item_name}</strong></div>
                            </div>
                        `;
                    }
                }
            });

            if (materialCount === 0) {
                hasSuppliers = true;
                gridHtml += `
                    <div class="supplier-card" style="border-color: rgba(255,255,255,0.05); background: rgba(255, 255, 255, 0.02); display: flex; flex-direction: column; justify-content: center; align-items: center; padding: 1.5rem; width: 100%; grid-column: 1 / -1; min-height: 120px;">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2" style="margin-bottom: 8px;"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                        <div style="color: var(--text-muted); font-weight: 500; font-size: 0.9rem; margin-bottom: 4px;">No Material Items Extracted</div>
                        <div style="color: var(--text-muted); font-size: 0.75rem; text-align: center;">Supplier suggestions are only available for physical material BOQ items (no materials were found in this BOQ).</div>
                    </div>
                `;
            }

            gridHtml += '</div>';

            if (hasSuppliers) {
                sectionHtml = `
                    <div style="margin-top: 1rem;">
                        <h4 style="margin: 0 0 1rem 0; font-size: 1rem; color: #60a5fa; display:flex; align-items:center; gap:8px;">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9Z"/><path d="m3 9 2.45-4.9A2 2 0 0 1 7.24 3h9.52a2 2 0 0 1 1.8 1.1L21 9"/><path d="M12 3v6"/></svg>
                            ${title}
                        </h4>
                        ${gridHtml}
                    </div>
                `;
            }

            return sectionHtml;
        }

        function generateSubcontractorSectionHtml(title, items) {
            let sectionHtml = '';
            let hasMatches = false;
            let gridHtml = '<div class="supplier-grid" style="margin-bottom: 2rem;">';

            items.forEach(item => {
                if (item.matched_subcontractors && item.matched_subcontractors.length > 0) {
                    hasMatches = true;
                    item.matched_subcontractors.forEach(m => {
                        const sub = m.subcontractor;
                        const cats = (sub.work_categories || []).join(', ');
                        const areas = (sub.service_areas || []).join(', ');
                        const valueInLakhs = Math.round((parseFloat(item.total_cost_max) || 2000000) / 100000);
                        
                        gridHtml += `
                            <div class="supplier-card" style="border: 1px solid rgba(167,139,250,0.25); background: rgba(167,139,250,0.02); display:flex; flex-direction:column; justify-content:space-between; min-height: 220px;">
                                <div>
                                    <div class="supplier-header" style="display:flex; justify-content:space-between; align-items:center; width:100%;">
                                        <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight:600; font-size:0.9rem; color:#c084fc;" title="${sub.company_name}">${sub.company_name}</span>
                                        <span style="background: rgba(251, 191, 36, 0.1); color: #fbbf24; padding: 2px 6px; border-radius: 4px; font-size: 0.65rem; font-weight: 600;">★ ${sub.rating}</span>
                                    </div>
                                    <div class="supplier-details" style="padding-top:6px; font-size:0.75rem;">
                                        <div style="display:flex; align-items:center; justify-content:space-between; width:100%; margin-bottom:4px;">
                                            <span style="color:#e2e8f0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 140px;">📍 ${areas}</span>
                                            <span style="background: rgba(167,139,250,0.15); color: #a78bfa; border: 1px solid rgba(167,139,250,0.3); padding: 2px 6px; border-radius: 4px; font-weight: 600;">Match: ${m.match_score}%</span>
                                        </div>
                                        <div style="margin-top: 4px; color:#cbd5e1;"><strong>Scope:</strong> ${cats}</div>
                                        <div style="font-size:0.7rem; color:#94a3b8; margin-top:2px;">Exp: ${sub.experience_years} years | Status: ${sub.capacity_status}</div>
                                        <div style="margin-top:6px; border-top:1px solid rgba(255,255,255,0.05); padding-top:4px; font-size:0.7rem; color:#cbd5e1;">
                                            👤 ${sub.contact_name} <br>
                                            📞 ${sub.contact_phone}
                                        </div>
                                    </div>
                                </div>
                                <div class="supplier-action" style="margin-top: 10px;">
                                    <button class="supplier-btn" style="width:100%; border-color: rgba(167,139,250,0.4); color:#a78bfa; background: rgba(167,139,250,0.1);" onclick="openCreateSubcontractModal('${item.item_name.replace(/'/g, "\\'")}', '${(item.item_category || item.item_type || '').replace(/'/g, "\\'")}', ${valueInLakhs * 100000})">Create Subcontract</button>
                                </div>
                            </div>
                        `;
                    });
                }
            });

            gridHtml += '</div>';

            if (hasMatches) {
                sectionHtml = `
                    <div style="margin-top: 1.5rem; border-top: 1px solid rgba(255,255,255,0.05); padding-top:1rem;">
                        <h4 style="margin: 0 0 1rem 0; font-size: 1rem; color: #a78bfa; display:flex; align-items:center; gap:8px;">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                            ${title}
                        </h4>
                        ${gridHtml}
                    </div>
                `;
            }

            return sectionHtml;
        }

        // RFQ Marketplace Handlers
        window.activeTenderId = null;
        window.activeTenderName = '';
        window.activeTenderLocation = '';

        document.addEventListener('change', (e) => {
            if (e.target.classList.contains('boq-select-checkbox') || e.target.classList.contains('supplier-select-checkbox')) {
                updateRfqSelectionBar();
            }
        });

        function updateRfqSelectionBar() {
            const itemsChecked = document.querySelectorAll('.boq-select-checkbox:checked').length;
            const suppliersChecked = document.querySelectorAll('.supplier-select-checkbox:checked').length;
            const bar = document.getElementById('rfq-float-bar');
            const summary = document.getElementById('rfq-selection-summary');

            if (itemsChecked > 0 && suppliersChecked > 0) {
                bar.style.display = 'flex';
                summary.innerText = `${itemsChecked} items & ${suppliersChecked} suppliers selected`;
            } else {
                bar.style.display = 'none';
            }
        }

        function openCreateRfqModal() {
            document.getElementById('rfq-project-name').value = window.activeTenderName || '';
            document.getElementById('rfq-location').value = window.activeTenderLocation || '';
            document.getElementById('rfq-modal').style.display = 'flex';
        }

        function closeRfqModal() {
            document.getElementById('rfq-modal').style.display = 'none';
        }

        async function submitCreateRfq() {
            const items = [];
            document.querySelectorAll('.boq-select-checkbox:checked').forEach(cb => {
                items.push({
                    boq_item_id: cb.getAttribute('data-id') || null,
                    product: cb.getAttribute('data-name'),
                    quantity: parseFloat(cb.getAttribute('data-qty')),
                    unit: cb.getAttribute('data-unit')
                });
            });

            const suppliers = [];
            document.querySelectorAll('.supplier-select-checkbox:checked').forEach(cb => {
                suppliers.push({
                    supplier_name: cb.getAttribute('data-name'),
                    location: cb.getAttribute('data-location'),
                    matched_oem: cb.getAttribute('data-oem') || null,
                    rating: cb.getAttribute('data-rating') ? parseFloat(cb.getAttribute('data-rating')) : null
                });
            });

            const body = {
                tender_id: window.activeTenderId,
                project_name: document.getElementById('rfq-project-name').value,
                location: document.getElementById('rfq-location').value,
                deadline: document.getElementById('rfq-deadline').value || null,
                notes: document.getElementById('rfq-notes').value,
                items: items,
                suppliers: suppliers
            };

            try {
                const res = await fetch('/api/v1/rfqs', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        'Authorization': 'Bearer ' + jwtToken
                    },
                    body: JSON.stringify(body)
                });
                const data = await res.json();
                if (res.ok) {
                    alert('RFQ successfully created and dispatched to suppliers!');
                    closeRfqModal();
                    document.querySelectorAll('.boq-select-checkbox:checked, .supplier-select-checkbox:checked').forEach(cb => cb.checked = false);
                    updateRfqSelectionBar();
                    loadRfqList();
                } else {
                    alert('Failed to create RFQ: ' + (data.error || 'Unknown error'));
                }
            } catch (err) {
                console.error(err);
                alert('Request failed. Check console.');
            }
        }

        function toggleRfqDashboard() {
            const panel = document.getElementById('rfq-dashboard-panel');
            if (panel.style.right === '0px') {
                panel.style.right = '-550px';
            } else {
                panel.style.right = '0px';
                loadRfqList();
            }
        }

        async function loadRfqList() {
            const container = document.getElementById('rfq-list-container');
            container.innerHTML = '<div style="color:var(--text-muted); text-align:center; padding: 2rem;">Loading RFQs...</div>';
            
            try {
                const res = await fetch('/api/v1/rfqs', {
                    method: 'GET',
                    headers: {
                        'Accept': 'application/json',
                        'Authorization': 'Bearer ' + jwtToken
                    }
                });
                const data = await res.json();
                if (res.ok && data.length > 0) {
                    container.innerHTML = '';
                    data.forEach(rfq => {
                        const dateStr = new Date(rfq.created_at).toLocaleDateString();
                        const statusClass = 'rfq-status-' + rfq.status.toLowerCase();
                        container.innerHTML += `
                            <div class="rfq-card">
                                <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
                                    <h4 style="color:white; font-size:0.95rem; margin:0;">${rfq.project_name}</h4>
                                    <span class="rfq-badge-status ${statusClass}">${rfq.status}</span>
                                </div>
                                <div style="font-size:0.75rem; color:var(--text-muted); margin-bottom:8px;">
                                    📍 ${rfq.location} | 📅 Created: ${dateStr}
                                </div>
                                <div style="font-size:0.8rem; color:#cbd5e1; margin-bottom:12px;">
                                    Items: <strong>${rfq.items_count}</strong> | Invites: <strong>${rfq.suppliers_count}</strong>
                                </div>
                                <div style="display:flex; gap:8px;">
                                    <button onclick="viewRfqComparison(${rfq.id})" style="flex:1; background:rgba(99,102,241,0.15); border:1px solid rgba(99,102,241,0.3); color:#818cf8; padding:6px; border-radius:4px; font-size:0.75rem; cursor:pointer;">Compare Quotes</button>
                                </div>
                            </div>
                        `;
                    });
                } else {
                    container.innerHTML = '<div style="color:var(--text-muted); text-align:center; padding: 2rem;">No RFQs created yet.</div>';
                }
            } catch (err) {
                console.error(err);
                container.innerHTML = '<div style="color:var(--danger); text-align:center; padding: 2rem;">Failed to load RFQs.</div>';
            }
        }

        async function viewRfqComparison(rfqId) {
            const bodyContainer = document.getElementById('comparison-body');
            bodyContainer.innerHTML = '<div style="color:var(--text-muted); text-align:center; padding: 2rem;">Running Quote Comparison Engine...</div>';
            document.getElementById('comparison-modal').style.display = 'flex';

            try {
                const rfqRes = await fetch(`/api/v1/rfqs/${rfqId}`, {
                    method: 'GET',
                    headers: { 'Authorization': 'Bearer ' + jwtToken, 'Accept': 'application/json' }
                });
                const rfqData = await rfqRes.json();

                const res = await fetch(`/api/v1/rfqs/${rfqId}/comparison`, {
                    method: 'GET',
                    headers: { 'Authorization': 'Bearer ' + jwtToken, 'Accept': 'application/json' }
                });
                const data = await res.json();

                if (res.ok && rfqRes.ok) {
                    if (data.quotes.length === 0) {
                        bodyContainer.innerHTML = `
                            <div style="color:var(--text-muted); text-align:center; padding: 2rem;">
                                No supplier responses received yet.
                            </div>
                            <div style="margin-top: 1rem; border-top:1px solid rgba(255,255,255,0.05); padding-top:1rem;">
                                <h4 style="color:white; margin-bottom:8px;">Supplier Portal Invite Links:</h4>
                                ${rfqData.suppliers.map(s => {
                                    const link = `${window.location.origin}/supplier-portal.html?token=${s.access_token}`;
                                    return `
                                        <div style="margin-bottom:8px; font-size:0.8rem; background:rgba(255,255,255,0.02); padding:8px; border-radius:4px; border:1px solid rgba(255,255,255,0.05);">
                                            <strong>${s.supplier_name}:</strong> <a href="${link}" target="_blank" style="color:#60a5fa; text-decoration:underline;">Open Supplier Portal</a>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        `;
                        return;
                    }

                    let html = '';

                    if (data.overall_recommendation) {
                        html += `
                            <div style="background:rgba(16,185,129,0.1); border:1px solid rgba(16,185,129,0.3); border-radius:8px; padding:1rem; margin-bottom:1.5rem;">
                                <div style="display:flex; justify-content:space-between; align-items:center;">
                                    <h4 style="color:#10b981; margin:0; font-size:1.05rem;">Overall Recommendation</h4>
                                    <span style="background:#10b981; color:white; padding:2px 8px; border-radius:12px; font-size:0.75rem; font-weight:bold;">Score: ${data.overall_recommendation.score}%</span>
                                </div>
                                <p style="color:white; font-weight:600; margin-top:8px; font-size:0.95rem;">${data.overall_recommendation.supplier_name}</p>
                                <p style="color:#cbd5e1; font-size:0.8rem; margin:4px 0 0 0;">${data.overall_recommendation.reason}</p>
                            </div>
                        `;
                    }

                    html += `
                        <div style="display:grid; grid-template-columns:repeat(2, 1fr); gap:10px; margin-bottom:1.5rem;">
                            <div style="background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.05); padding:10px; border-radius:6px;">
                                <div style="color:var(--text-muted); font-size:0.75rem;">Lowest Price</div>
                                <div style="color:#10b981; font-weight:bold; font-size:0.95rem; margin-top:4px;">${data.lowest_price ? data.lowest_price.supplier_name + ' (₹' + Number(data.lowest_price.total_price).toLocaleString() + ')' : 'N/A'}</div>
                            </div>
                            <div style="background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.05); padding:10px; border-radius:6px;">
                                <div style="color:var(--text-muted); font-size:0.75rem;">Fastest Delivery</div>
                                <div style="color:#60a5fa; font-weight:bold; font-size:0.95rem; margin-top:4px;">${data.fastest_delivery ? data.fastest_delivery.supplier_name + ' (' + data.fastest_delivery.delivery_days + ' Days)' : 'N/A'}</div>
                            </div>
                            <div style="background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.05); padding:10px; border-radius:6px;">
                                <div style="color:var(--text-muted); font-size:0.75rem;">Highest Rated Supplier</div>
                                <div style="color:#fbbf24; font-weight:bold; font-size:0.95rem; margin-top:4px;">${data.highest_rated ? data.highest_rated.supplier_name + ' (★ ' + data.highest_rated.rating + ')' : 'N/A'}</div>
                            </div>
                            <div style="background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.05); padding:10px; border-radius:6px;">
                                <div style="color:var(--text-muted); font-size:0.75rem;">Nearest Supplier</div>
                                <div style="color:#a78bfa; font-weight:bold; font-size:0.95rem; margin-top:4px;">${data.nearest_supplier ? data.nearest_supplier.supplier_name + ' (' + data.nearest_supplier.location + ')' : 'N/A'}</div>
                            </div>
                        </div>
                    `;

                    html += `<h4 style="color:white; margin:1.5rem 0 0.5rem 0;">Detailed Price Matrices</h4>`;
                    html += `<div style="overflow-x:auto;"><table class="comparison-table"><thead><tr><th>Product Item</th>`;
                    data.quotes.forEach(q => {
                        html += `<th>${q.supplier_name}</th>`;
                    });
                    html += `</tr></thead><tbody>`;

                    rfqData.items.forEach(item => {
                        html += `<tr><td><strong>${item.product}</strong><br><span style="font-size:0.75rem; color:var(--text-muted);">Qty: ${item.quantity} ${item.unit || ''}</span></td>`;
                        data.quotes.forEach(q => {
                            const matchItem = q.items_breakdown.find(qi => qi.rfq_item_id === item.id);
                            if (matchItem) {
                                html += `<td>₹${Number(matchItem.unit_price).toLocaleString()}<br><span style="font-size:0.75rem; color:var(--text-muted);">Total: ₹${Number(matchItem.cost).toLocaleString()}</span></td>`;
                            } else {
                                html += `<td>-</td>`;
                            }
                        });
                        html += `</tr>`;
                    });

                    html += `<tr style="background:rgba(255,255,255,0.02); font-weight:bold;"><td>Total Quoted Cost</td>`;
                    data.quotes.forEach(q => {
                        html += `<td>₹${Number(q.total_price).toLocaleString()}</td>`;
                    });
                    html += `</tr>`;

                    html += `<tr><td>Delivery Timeline</td>`;
                    data.quotes.forEach(q => {
                        html += `<td>${q.delivery_days} Days</td>`;
                    });
                    html += `</tr>`;

                    if (rfqData.status !== 'Closed') {
                        html += `<tr><td>Award Decision</td>`;
                        data.quotes.forEach(q => {
                            html += `<td><button onclick="awardRfqSupplier(${rfqId}, ${q.rfq_supplier_id})" style="background:#10b981; border:none; color:white; padding:6px 12px; border-radius:4px; font-weight:600; cursor:pointer; font-size:0.75rem;">Award Contract</button></td>`;
                        });
                        html += `</tr>`;
                    }

                    html += `</tbody></table></div>`;
                    bodyContainer.innerHTML = html;
                } else {
                    bodyContainer.innerHTML = '<div style="color:var(--danger); text-align:center; padding: 2rem;">Failed to fetch comparison report.</div>';
                }
            } catch (err) {
                console.error(err);
                bodyContainer.innerHTML = '<div style="color:var(--danger); text-align:center; padding: 2rem;">Error connecting to comparison services.</div>';
            }
        }

        function closeComparisonModal() {
            document.getElementById('comparison-modal').style.display = 'none';
        }

        async function awardRfqSupplier(rfqId, rfqSupplierId) {
            if (!confirm('Are you sure you want to award this contract? This will close the RFQ.')) return;
            try {
                const res = await fetch(`/api/v1/rfqs/${rfqId}/award`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        'Authorization': 'Bearer ' + jwtToken
                    },
                    body: JSON.stringify({ rfq_supplier_id: rfqSupplierId })
                });
                const data = await res.json();
                if (res.ok) {
                    alert('RFQ awarded successfully!');
                    closeComparisonModal();
                    loadRfqList();
                } else {
                    alert('Award failed: ' + (data.error || 'Unknown error'));
                }
            } catch (err) {
                console.error(err);
            }
        }

        // Subcontractor Marketplace UI Logic
        function switchDashboardTab(tab) {
            const rfqBtn = document.getElementById('tab-btn-rfq');
            const subBtn = document.getElementById('tab-btn-subcontract');
            const rfqContainer = document.getElementById('rfq-tab-container');
            const subContainer = document.getElementById('subcontract-tab-container');

            if (tab === 'rfq') {
                rfqBtn.style.color = 'white';
                rfqBtn.style.borderBottom = '2px solid #6366f1';
                subBtn.style.color = 'var(--text-muted)';
                subBtn.style.borderBottom = 'none';
                rfqContainer.style.display = 'flex';
                subContainer.style.display = 'none';
                loadRfqList();
            } else {
                subBtn.style.color = 'white';
                subBtn.style.borderBottom = '2px solid #6366f1';
                rfqBtn.style.color = 'var(--text-muted)';
                rfqBtn.style.borderBottom = 'none';
                rfqContainer.style.display = 'none';
                subContainer.style.display = 'flex';
                loadSubcontractOpportunitiesList();
            }
        }

        function openCreateSubcontractModal(itemName, category, estimatedValue) {
            document.getElementById('sub-title').value = 'Subcontract: ' + itemName;
            document.getElementById('sub-work-type').value = category || '';
            document.getElementById('sub-location').value = window.activeTenderLocation || '';
            document.getElementById('sub-value').value = estimatedValue || '';
            document.getElementById('sub-duration').value = '6';
            document.getElementById('sub-description').value = 'Subcontract requirement for ' + itemName + ' scope extracted from ' + (window.activeTenderName || 'tender') + '.';
            document.getElementById('subcontract-modal').style.display = 'flex';
        }

        function closeSubcontractModal() {
            document.getElementById('subcontract-modal').style.display = 'none';
        }

        async function submitCreateSubcontractOpportunity() {
            const body = {
                tender_id: window.activeTenderId,
                title: document.getElementById('sub-title').value,
                work_type: document.getElementById('sub-work-type').value,
                location: document.getElementById('sub-location').value,
                estimated_value: parseFloat(document.getElementById('sub-value').value),
                duration_months: parseInt(document.getElementById('sub-duration').value),
                description: document.getElementById('sub-description').value
            };

            try {
                const res = await fetch('/api/v1/subcontract-opportunities', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        'Authorization': 'Bearer ' + jwtToken
                    },
                    body: JSON.stringify(body)
                });
                const data = await res.json();
                if (res.ok) {
                    alert('Subcontract opportunity successfully posted!');
                    closeSubcontractModal();
                    loadSubcontractOpportunitiesList();
                } else {
                    alert('Failed to post opportunity: ' + (data.error || 'Unknown error'));
                }
            } catch (err) {
                console.error(err);
                alert('Request failed. Check console.');
            }
        }

        async function loadSubcontractOpportunitiesList() {
            const container = document.getElementById('subcontract-list-container');
            container.innerHTML = '<div style="color:var(--text-muted); text-align:center; padding: 2rem;">Loading opportunities...</div>';

            try {
                const res = await fetch('/api/v1/subcontract-opportunities', {
                    method: 'GET',
                    headers: {
                        'Accept': 'application/json',
                        'Authorization': 'Bearer ' + jwtToken
                    }
                });
                const data = await res.json();
                if (res.ok && data.length > 0) {
                    container.innerHTML = '';
                    data.forEach(opp => {
                        const dateStr = new Date(opp.created_at).toLocaleDateString();
                        container.innerHTML += `
                            <div class="rfq-card" style="border-color: rgba(167,139,250,0.15);">
                                <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
                                    <h4 style="color:white; font-size:0.95rem; margin:0;">${opp.title}</h4>
                                    <span class="rfq-badge-status rfq-status-sent">${opp.status}</span>
                                </div>
                                <div style="font-size:0.75rem; color:var(--text-muted); margin-bottom:8px;">
                                    📍 ${opp.location} | 📅 Posted: ${dateStr}
                                </div>
                                <div style="font-size:0.8rem; color:#cbd5e1; margin-bottom:12px;">
                                    Category: <strong>${opp.work_type}</strong> | Value: <strong>₹${Number(opp.estimated_value).toLocaleString()}</strong> | Duration: <strong>${opp.duration_months} Months</strong>
                                </div>
                                <p style="font-size:0.75rem; color:var(--text-muted); line-height:1.4; margin-bottom:8px; max-height:80px; overflow:auto;">
                                    ${opp.description || 'No description provided.'}
                                </p>
                                <div style="display:flex; gap:8px;">
                                    <button onclick="viewSubcontractorMatches(${opp.id})" style="flex:1; background:rgba(167,139,250,0.15); border:1px solid rgba(167,139,250,0.3); color:#a78bfa; padding:6px; border-radius:4px; font-size:0.75rem; cursor:pointer;">View Matches</button>
                                </div>
                            </div>
                        `;
                    });
                } else {
                    container.innerHTML = '<div style="color:var(--text-muted); text-align:center; padding: 2rem;">No subcontractor opportunities posted yet.</div>';
                }
            } catch (err) {
                console.error(err);
                container.innerHTML = '<div style="color:var(--danger); text-align:center; padding: 2rem;">Failed to load opportunities.</div>';
            }
        }

        async function viewSubcontractorMatches(oppId) {
            const bodyContainer = document.getElementById('comparison-body');
            bodyContainer.innerHTML = '<div style="color:var(--text-muted); text-align:center; padding: 2rem;">Running Subcontractor Matching Engine...</div>';
            document.getElementById('comparison-modal').style.display = 'flex';

            try {
                const res = await fetch(`/api/v1/subcontract-opportunities/${oppId}/matches`, {
                    method: 'GET',
                    headers: { 'Authorization': 'Bearer ' + jwtToken, 'Accept': 'application/json' }
                });
                const data = await res.json();

                if (res.ok) {
                    if (data.matches.length === 0) {
                        bodyContainer.innerHTML = '<div style="color:var(--text-muted); text-align:center; padding: 2rem;">No matching subcontractors found in database for this work type category.</div>';
                        return;
                    }

                    let html = `<h3 style="color:white; margin-bottom:1rem;">Matched Subcontractors for ${data.opportunity.title}</h3>`;
                    data.matches.forEach(m => {
                        const sub = m.subcontractor;
                        const cats = (sub.work_categories || []).join(', ');
                        const areas = (sub.service_areas || []).join(', ');

                        html += `
                            <div style="background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.05); padding:1rem; border-radius:8px; margin-bottom:0.75rem; display:flex; justify-content:space-between; align-items:flex-start;">
                                <div>
                                    <h4 style="color:#a78bfa; margin:0; font-size:1rem;">${sub.company_name} (★ ${sub.rating})</h4>
                                    <p style="font-size:0.8rem; color:#cbd5e1; margin-top:4px;">📍 Areas: ${areas} | Work Categories: ${cats}</p>
                                    <p style="font-size:0.75rem; color:var(--text-muted); margin-top:2px;">Exp: ${sub.experience_years} years | Min/Max Value: ₹${Number(sub.min_project_value).toLocaleString()} - ₹${Number(sub.max_project_value).toLocaleString()}</p>
                                    <div style="margin-top:6px; font-size:0.75rem; color:#cbd5e1;">
                                        <strong>Contact:</strong> ${sub.contact_name} | Phone: ${sub.contact_phone} | Email: ${sub.contact_email}
                                    </div>
                                </div>
                                <div style="text-align:right;">
                                    <span style="background:rgba(167,139,250,0.15); color:#a78bfa; border:1px solid rgba(167,139,250,0.3); padding:4px 8px; border-radius:4px; font-size:0.75rem; font-weight:bold;">Match: ${m.match_score}%</span>
                                    <div style="font-size:0.65rem; color:var(--text-muted); margin-top:6px;">
                                        Loc: ${m.breakdown.location} | Cap: ${m.breakdown.capacity} | Exp: ${m.breakdown.experience} | Rat: ${m.breakdown.rating}
                                    </div>
                                </div>
                            </div>
                        `;
                    });
                    bodyContainer.innerHTML = html;
                } else {
                    bodyContainer.innerHTML = '<div style="color:var(--danger); text-align:center; padding: 2rem;">Failed to retrieve subcontractor matches.</div>';
                }
            } catch (err) {
                console.error(err);
                bodyContainer.innerHTML = '<div style="color:var(--danger); text-align:center; padding: 2rem;">Error connecting to matching services.</div>';
            }
        }
    </script>
</body>

</html>