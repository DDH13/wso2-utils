/**
 * Injected into the "APIM Patch - Rotation" Google Chat space by the
 * extension. Finds the active peer test thread (e.g. "PEER TEST 4.0.0" or
 * "PEER TEST API / AI GATEWAY 1.2.0") and puts the update description into
 * its reply box, or, if there is no active thread, drafts the title message
 * that starts one. It never sends anything: the user reviews and presses Enter.
 *
 * A thread is finished once its root message has a ✅ reaction. Threads are
 * recreated every week, so only the newest root with a matching title counts:
 * if that one is ✅-reacted, a new thread is needed. Titles match ignoring
 * case, "-", "/" and spacing, since older ones were written differently.
 */
(() => {
    if (window.__patchMessageChat) return;

    // Everything that depends on Google Chat's markup lives here.
    const SELECTORS = {
        messageList: '[jsname="iyUusd"]',
        threadRoot: 'div[role="group"][data-is-initial-message-of-thread="true"]',
        messageText: '[jsname="bgckF"]',
        threadContainer: '[jsname="JT2yOd"]',
        repliesButton: '[jsname="agxZgf"]',
        textbox: '[role="textbox"]',
        replyTextbox: '[role="textbox"][aria-label="Reply"]',
    };
    const DONE_REACTION = '✅';
    const MAX_HISTORY_SCROLLS = 40;
    const NEW_THREAD_WAIT_MS = 15 * 60 * 1000;

    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    const isVisible = el => !!el && el.offsetParent !== null;

    async function waitFor(fn, timeoutMs, intervalMs = 250) {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
            const value = fn();
            if (value) return value;
            await sleep(intervalMs);
        }
        return null;
    }

    // --- banner -----------------------------------------------------------

    const BANNER_ID = 'patch-message-chat-banner';
    const COLORS = { info: '#0b57d0', action: '#e65100', ok: '#2e7d32', error: '#c62828' };

    function banner(text, kind = 'info') {
        let el = document.getElementById(BANNER_ID);
        if (!el) {
            el = document.createElement('div');
            el.id = BANNER_ID;
            Object.assign(el.style, {
                position: 'fixed', top: '12px', left: '50%', transform: 'translateX(-50%)',
                zIndex: '2147483647', padding: '10px 36px 10px 16px', borderRadius: '8px', color: '#fff',
                font: '14px/1.4 sans-serif', boxShadow: '0 4px 12px rgba(0,0,0,.35)', maxWidth: '640px',
            });
            const close = document.createElement('span');
            close.textContent = '×';
            Object.assign(close.style, { position: 'absolute', right: '12px', top: '8px', cursor: 'pointer', fontSize: '18px' });
            close.addEventListener('click', () => el.remove());
            el.appendChild(document.createElement('span'));
            el.appendChild(close);
            document.body.appendChild(el);
        }
        el.style.background = COLORS[kind] || COLORS.info;
        el.firstChild.textContent = text;
    }

    // --- reading messages -------------------------------------------------

    const normalize = text => (text || '').replace(/\s+/g, ' ').trim();

    // "PEER TEST - API / AI Gateway 1.2.0" -> "peer test api ai gateway 1.2.0"
    const threadKey = text => normalize((text || '').toLowerCase().replace(/[-/]/g, ' '));

    function rootText(root) {
        return normalize(root.querySelector(SELECTORS.messageText)?.innerText);
    }

    function threadId(root) {
        return root.getAttribute('data-id');
    }

    function isDone(root) {
        return [...root.querySelectorAll('[aria-label], img[alt]')].some(el => {
            const label = el.getAttribute('aria-label') || el.getAttribute('alt') || '';
            return label.startsWith(`${DONE_REACTION} reaction`) || label === DONE_REACTION;
        });
    }

    function messageList() {
        return document.querySelector(SELECTORS.messageList);
    }

    // Roots in the space's main message list, oldest first.
    function listRoots() {
        const list = messageList();
        return list ? [...list.querySelectorAll(SELECTORS.threadRoot)] : [];
    }

    function newestMatchingRoot(title) {
        const wanted = threadKey(title);
        return listRoots().filter(root => threadKey(rootText(root)) === wanted).pop() || null;
    }

    // Newest root titled `title`, scrolling up through history until one is
    // loaded or the top of the space is reached.
    async function findNewestRoot(title) {
        const list = messageList();
        list.scrollTop = list.scrollHeight;
        await sleep(500);
        for (let i = 0; i <= MAX_HISTORY_SCROLLS; i++) {
            const root = newestMatchingRoot(title);
            if (root) return root;
            banner(`Looking for "${title}" in older messages...`);
            const before = listRoots().length;
            list.scrollTop = 0;
            await waitFor(() => listRoots().length > before, 4000);
            if (listRoots().length === before) break; // nothing more loaded: top of the space
        }
        return null;
    }

    // --- composing --------------------------------------------------------

    function paste(textbox, text, html) {
        textbox.focus();
        const data = new DataTransfer();
        data.setData('text/plain', text);
        if (html) data.setData('text/html', html);
        const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
        textbox.dispatchEvent(event);
        if (!event.defaultPrevented) document.execCommand('insertText', false, text);
    }

    const escapeHtml = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    // The message as HTML, one <div> per line, with the number in its
    // "U2: <id>" line linked to the update page. Chat keeps the link and turns
    // "  - file" lines into a bulleted list, as it does for a plain paste.
    function messageHtml(message, updateUrl) {
        return message.split('\n').map(line => {
            let html = escapeHtml(line).replace(/^ +/, spaces => '&nbsp;'.repeat(spaces.length));
            if (updateUrl) html = html.replace(/^U2: (\d+)/, (_, id) => `U2: <a href="${escapeHtml(updateUrl)}">${id}</a>`);
            return `<div>${html || '<br>'}</div>`;
        }).join('');
    }

    function clearTextbox(textbox) {
        textbox.focus();
        document.execCommand('selectAll');
        document.execCommand('delete');
    }

    // Paste with the U2 link; if Chat drops the link, paste plain text with
    // the update URL written out instead.
    async function pasteMessage(textbox, message, updateUrl) {
        if (!updateUrl) {
            paste(textbox, message);
            return;
        }
        paste(textbox, message, messageHtml(message, updateUrl));
        await sleep(300);
        if ([...textbox.querySelectorAll('a')].some(a => a.href === updateUrl)) return;
        clearTextbox(textbox);
        paste(textbox, message.replace(/^U2: (\d+)/, `U2: $1 (${updateUrl})`));
    }

    function hasText(textbox) {
        return normalize(textbox.innerText) !== '';
    }

    function mainComposer() {
        const list = messageList();
        return [...document.querySelectorAll(SELECTORS.textbox)]
            .find(box => isVisible(box) && box.getAttribute('aria-label') !== 'Reply' && !(list && list.contains(box)));
    }

    async function openThread(root) {
        const id = threadId(root);
        const container = root.closest(SELECTORS.threadContainer) || root.parentElement;
        const button = container.querySelector(SELECTORS.repliesButton)
            || [...container.querySelectorAll('[role="button"], button')].find(b => normalize(b.innerText) === 'Reply');
        if (!button) throw new Error('Could not find the reply button of the thread');
        root.scrollIntoView({ block: 'center' });
        button.click();
        const box = await waitFor(() => location.pathname.endsWith(`/topic/${id}`)
            && [...document.querySelectorAll(SELECTORS.replyTextbox)].find(isVisible), 10000);
        if (!box) throw new Error('The thread did not open');
        return box;
    }

    async function fillReply(root, title, message, updateUrl) {
        banner(`Opening "${title}"...`);
        const box = await openThread(root);
        if (hasText(box)) {
            banner(`The "${title}" reply box already has a draft - not touching it. The description is on your clipboard.`, 'error');
            return;
        }
        await pasteMessage(box, message, updateUrl);
        banner(`Added the description to "${title}". Review it and press Enter to send.`, 'ok');
    }

    // Draft the thread starter, wait for the user to send it, then fill the
    // new thread's reply box.
    async function startThread(title, message, updateUrl, reason) {
        const composer = mainComposer();
        if (!composer) throw new Error('Could not find the message box of the space');
        if (hasText(composer)) throw new Error('The message box of the space already has a draft');
        const known = new Set(listRoots().map(threadId));
        paste(composer, title);
        banner(`${reason} Drafted "${title}" - press Enter to start the thread; the description is added to it next.`, 'action');

        const wanted = threadKey(title);
        const root = await waitFor(() => listRoots().find(r => !known.has(threadId(r))
            && threadKey(rootText(r)) === wanted), NEW_THREAD_WAIT_MS, 500);
        if (!root) {
            banner(`Gave up waiting for "${title}" to be sent. The description is on your clipboard.`, 'error');
            return;
        }
        // Let Chat swap the pending message for the stored one.
        await sleep(2000);
        await fillReply(newestMatchingRoot(title) || root, title, message, updateUrl);
    }

    async function run(title, message, updateUrl) {
        title = normalize(title);
        try {
            banner(`Looking for "${title}"...`);
            if (!await waitFor(() => messageList() && listRoots().length, 30000)) {
                throw new Error('The messages of the space did not load');
            }
            const root = await findNewestRoot(title);
            if (root && !isDone(root)) {
                await fillReply(root, title, message, updateUrl);
            } else {
                await startThread(title, message, updateUrl, root
                    ? `The latest "${title}" is marked ${DONE_REACTION}.`
                    : `No "${title}" thread found.`);
            }
        } catch (err) {
            console.error('patch-message:', err);
            banner(`${err.message}. The description is on your clipboard - paste it manually.`, 'error');
        }
    }

    window.__patchMessageChat = { run };
})();
