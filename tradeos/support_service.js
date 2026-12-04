/**
 * TradeOS Customer Support Ticket & Payment Webhook Audit Service
 * Persists tickets in data/support_tickets.json and webhook events in data/webhook_events.jsonl
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, 'data');
const TICKETS_FILE = path.join(DATA_DIR, 'support_tickets.json');
const WEBHOOK_LOG = path.join(DATA_DIR, 'webhook_events.jsonl');

if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readTickets() {
    try {
        if (!fs.existsSync(TICKETS_FILE)) return [];
        const arr = JSON.parse(fs.readFileSync(TICKETS_FILE, 'utf8'));
        return Array.isArray(arr) ? arr : [];
    } catch {
        return [];
    }
}

function writeTickets(list) {
    const tmp = TICKETS_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf8');
    fs.renameSync(tmp, TICKETS_FILE);
}

function createTicket({ userId = null, name, email, phone = '', category = 'General Inquiry', subject, message }) {
    const cleanSubject = String(subject || '').trim();
    const cleanMsg = String(message || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanSubject || !cleanMsg || !cleanEmail) {
        throw new Error('Email, subject, and description are required.');
    }

    const ticket = {
        id: 'TKT-' + Date.now().toString(36).toUpperCase() + '-' + crypto.randomBytes(2).toString('hex').toUpperCase(),
        userId: userId || null,
        name: String(name || 'TradeOS User').trim().slice(0, 80),
        email: cleanEmail.slice(0, 100),
        phone: String(phone || '').trim().slice(0, 25),
        category: String(category || 'General Inquiry').trim().slice(0, 50),
        subject: cleanSubject.slice(0, 140),
        message: cleanMsg.slice(0, 2000),
        status: 'open',
        adminReply: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };

    const list = readTickets();
    list.unshift(ticket);
    writeTickets(list);
    return ticket;
}

function getTicketsByUser(userId, email) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    return readTickets().filter(t => (userId && t.userId === userId) || (cleanEmail && t.email === cleanEmail));
}

function getAllTicketsAdmin() {
    return readTickets();
}

function updateTicketAdmin(ticketId, { status, adminReply }) {
    const list = readTickets();
    const idx = list.findIndex(t => t.id === ticketId);
    if (idx === -1) throw new Error('Support ticket not found.');

    if (status && ['open', 'in_progress', 'resolved', 'closed'].includes(status)) {
        list[idx].status = status;
    }
    if (adminReply !== undefined) {
        list[idx].adminReply = String(adminReply).trim().slice(0, 1500);
    }
    list[idx].updatedAt = new Date().toISOString();
    writeTickets(list);
    return list[idx];
}

function logWebhookEvent(evt) {
    try {
        const line = JSON.stringify({ ...evt, loggedAt: new Date().toISOString() }) + '\n';
        fs.appendFileSync(WEBHOOK_LOG, line, 'utf8');
    } catch (e) {}
}

function hasProcessedWebhookEvent(eventId) {
    if (!eventId || !fs.existsSync(WEBHOOK_LOG)) return false;
    try {
        const content = fs.readFileSync(WEBHOOK_LOG, 'utf8');
        return content.includes(`"eventId":"${String(eventId).replace(/"/g, '')}"`);
    } catch {
        return false;
    }
}

module.exports = {
    createTicket,
    getTicketsByUser,
    getAllTicketsAdmin,
    updateTicketAdmin,
    logWebhookEvent,
    hasProcessedWebhookEvent
};
