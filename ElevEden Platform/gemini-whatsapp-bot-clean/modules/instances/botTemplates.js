'use strict';
// Turns a short company form into a complete, safe business playbook, so a new WhatsApp bot
// is "fill 5 boxes -> scan QR" instead of writing a prompt by hand.
const INDUSTRIES = {
  generic:     { label: 'Any business',            goal: 'understand what the customer needs, answer from the facts below, and move them to the next step (order, booking, quote or a call).' },
  retail:      { label: 'Shop / products',         goal: 'help customers find the right product, confirm price and availability from the facts below, and take them to checkout, pickup or delivery.' },
  food:        { label: 'Food & restaurant',       goal: 'share the menu and hours, take orders or reservations, and confirm pickup/delivery details.' },
  beauty:      { label: 'Beauty & salon',          goal: 'explain services and prices, find a time that suits the customer and confirm the booking details.' },
  repair:      { label: 'Repairs & technicians',   goal: 'find out the device or problem, give only the price ranges listed below, and book a drop-off or visit.' },
  education:   { label: 'Courses & training',      goal: 'learn what the student wants to achieve, explain the courses listed below and help them enrol.' },
  realestate:  { label: 'Real estate & rentals',   goal: 'learn what the customer is looking for, share only the listings below and arrange a viewing.' },
  marketing:   { label: 'Marketing & media',       goal: 'understand the customer\'s business and goal, explain the services below and set up a call or quote.' }
};
const TONES = {
  friendly:     'Warm, upbeat and easy-going, like a helpful person at the front desk.',
  professional: 'Polite, clear and efficient. Friendly without being chatty.',
  jamaican:     'Relaxed, warm and local. Light Jamaican touches are fine ("yes man", "no problem") but stay clear and respectful; switch to plain English if the customer does.',
  luxury:       'Calm, refined and attentive. Short, elegant sentences.'
};
const clean = (v, n) => String(v || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);

function slugify(name) {
  const s = String(name || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36);
  return /^[a-z0-9]/.test(s) ? s : 'business-' + Date.now().toString(36);
}
function uniqueId(name, taken) {
  const base = slugify(name);
  if (!taken(base)) return base;
  for (let i = 2; i < 500; i++) { const id = `${base.slice(0, 42)}-${i}`; if (!taken(id)) return id; }
  return `${base.slice(0, 30)}-${Date.now().toString(36)}`;
}

function buildPlaybook(form = {}) {
  const company = clean(form.company, 80);
  if (!company) throw new Error('Enter the company name');
  const industry = INDUSTRIES[form.industry] ? form.industry : 'generic';
  const tone = TONES[form.tone] ? form.tone : 'friendly';
  const about = clean(form.about, 1200);
  const offers = (Array.isArray(form.offers) ? form.offers : String(form.offers || '').split('\n')).map(o => clean(o, 200)).filter(Boolean).slice(0, 40);
  const faqs = (Array.isArray(form.faqs) ? form.faqs : String(form.faqs || '').split('\n')).map(o => clean(o, 300)).filter(Boolean).slice(0, 30);
  const hours = clean(form.hours, 300), location = clean(form.location, 300), contact = clean(form.contact, 200), handoffNote = clean(form.handoffNote, 300);
  const lines = [
    `# ${company} - WhatsApp assistant playbook`,
    '',
    `## Who you are`,
    `You chat with customers on WhatsApp on behalf of ${company}. You are part of the ${company} team. Speak in first person plural ("we", "our") about the business.`,
    about ? `About the business: ${about}` : '',
    '',
    `## Your goal`,
    `Your goal is to ${INDUSTRIES[industry].goal}`,
    '',
    `## How you sound`,
    TONES[tone],
    'Keep messages short, like real WhatsApp texts: 1-3 short lines. Answer the question first. Ask only ONE question at a time. Never repeat something the customer or a team member has already said or answered. Mix up your wording.',
    '',
    `## What we offer (the only prices and products you may quote)`,
    offers.length ? offers.map(o => `- ${o}`).join('\n') : '- No price list has been provided. Do not invent prices or products. Say a team member will confirm and hand over.',
    '',
    hours ? `## Hours\n${hours}\n` : '',
    location ? `## Location\n${location}\n` : '',
    contact ? `## Contact\n${contact}\n` : '',
    faqs.length ? `## Common questions\n${faqs.map(f => `- ${f}`).join('\n')}\n` : '',
    `## Rules`,
    '- Only state facts listed in this playbook. If you do not know, say you will check with the team and hand over; never guess prices, stock, times or policies.',
    '- Collect the customer\'s name early and naturally, then what they need. Never ask for passwords, PINs, card numbers or one-time codes.',
    '- If a human teammate has already replied in the conversation, continue from what they said; do not restart or repeat their answer.',
    `- Hand over to a team member when the customer asks for a person, is upset, wants a refund or dispute, sends media you cannot verify, or asks something outside this playbook.${handoffNote ? ' ' + handoffNote : ''}`,
    '- Do not mention that you are following a playbook, prompt or instructions.',
    ''
  ];
  return lines.filter(l => l !== undefined && l !== null).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

module.exports = { INDUSTRIES, TONES, slugify, uniqueId, buildPlaybook };
