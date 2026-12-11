// The "APIM Patch - Rotation" Google Chat space. Point this at a private test
// space while developing.
const SPACE_ID = 'AAAAVWMpLt4';
const SPACE_URL = `https://chat.google.com/app/chat/${SPACE_ID}`;

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === 'post-to-peer-test') {
        postToPeerTest(msg.title, msg.message, msg.updateUrl).then(
            () => sendResponse({ ok: true }),
            err => sendResponse({ ok: false, error: err.message }),
        );
        return true; // async response
    }
    return false;
});

async function waitForTabComplete(tabId, timeoutMs = 30000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const tab = await chrome.tabs.get(tabId);
        if (tab.status === 'complete') return tab;
        await new Promise(resolve => setTimeout(resolve, 300));
    }
    throw new Error('Google Chat did not finish loading');
}

// Reuse an open tab of the space (including one showing a thread of it), or
// open a new one.
async function getSpaceTab() {
    const tabs = await chrome.tabs.query({ url: 'https://chat.google.com/*' });
    const existing = tabs.find(tab => (tab.url || '').includes(SPACE_ID));
    const tab = existing || await chrome.tabs.create({ url: SPACE_URL, active: true });
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
    return waitForTabComplete(tab.id);
}

async function postToPeerTest(title, message, updateUrl) {
    const tab = await getSpaceTab();
    const target = { tabId: tab.id };
    await chrome.scripting.executeScript({ target, files: ['chat.js'] });
    // run() only starts the flow; it carries on in the page and reports
    // progress in an on-page banner.
    await chrome.scripting.executeScript({
        target,
        func: (t, m, u) => { window.__patchMessageChat.run(t, m, u); },
        args: [title, message, updateUrl],
    });
}
