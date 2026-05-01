// OrderTrack Options Page
(() => {
const DEFAULTS = {
autoCapture: true,
detectionSensitivity: 'balanced', // strict | balanced | lenient
siteControlMode: 'all', // all | allowlist | blocklist | disabled
allowedSites: [],
blockedSites: [],
defaultCurrency: 'USD',
numberFormat: 'US', // US | EU | IN
csvLineEndings: 'CRLF' // CRLF | LF
};


const qs = (sel) => document.querySelector(sel);
const el = {
autoCapture: qs('#autoCapture'),
detectionSensitivity: qs('#detectionSensitivity'),
siteControlMode: qs('#siteControlMode'),
allowedSites: qs('#allowedSites'),
blockedSites: qs('#blockedSites'),
defaultCurrency: qs('#defaultCurrency'),
numberFormat: qs('#numberFormat'),
csvLineEndings: qs('#csvLineEndings'),
saveBtn: qs('#saveBtn'),
resetBtn: qs('#resetBtn'),
exportBtn: qs('#exportBtn'),
importBtn: qs('#importBtn'),
importFile: qs('#importFile'),
status: qs('#status'),
openPrivacy: qs('#openPrivacy')
};


async function load() {
const { settings = {} } = await chrome.storage.local.get(['settings']);
const cfg = { ...DEFAULTS, ...settings };


el.autoCapture.checked = cfg.autoCapture !== false;
el.detectionSensitivity.value = cfg.detectionSensitivity;
el.siteControlMode.value = cfg.siteControlMode;
el.allowedSites.value = (cfg.allowedSites || []).join('\n');
el.blockedSites.value = (cfg.blockedSites || []).join('\n');
el.defaultCurrency.value = cfg.defaultCurrency;
el.numberFormat.value = cfg.numberFormat;
el.csvLineEndings.value = cfg.csvLineEndings;
}


function parseDomains(text) {
return (text || '')
.split(/[\n,]/g)
.map(s => s.trim().toLowerCase())
.filter(Boolean)
.map(s => s.replace(/^https?:\/\//, ''))
.map(s => s.replace(/\/.*$/, '')) // keep hostname only
.filter(s => /[a-z0-9.-]/.test(s));
}


async function save() {
const next = {
autoCapture: el.autoCapture.checked,
detectionSensitivity: el.detectionSensitivity.value,
siteControlMode: el.siteControlMode.value,
allowedSites: parseDomains(el.allowedSites.value),
blockedSites: parseDomains(el.blockedSites.value),
defaultCurrency: el.defaultCurrency.value,
numberFormat: el.numberFormat.value,
csvLineEndings: el.csvLineEndings.value
};


await chrome.storage.local.set({ settings: next });
toast('Saved ✓');
})();