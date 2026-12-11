/**
 * Content script for UMT update pages. Adds a "Post to Thread" button next to
 * "Subscribe". Clicking it builds the patch message (buildPatchMessage from
 * patch-message.js), copies it, and asks the background worker to add it to
 * the update's PEER TEST thread in the APIM Patch - Rotation space.
 */
(() => {
    const BUTTON_ATTR = 'data-patch-message';
    const UPDATE_PATH = /\/engineering\/umt\/updates\/(\d+)/;

    // Product block (from Product Analysis Results) -> peer test thread title.
    // The API and AI gateways share one thread.
    const THREAD_TITLES = [
        [/^wso2am(-|$)/, v => `PEER TEST ${v}`],
        [/^wso2apip-(api|ai)-gateway$/, v => `PEER TEST API / AI GATEWAY ${v}`],
        [/^wso2apip-api-portal$/, v => `PEER TEST API Portal ${v}`],
        [/^wso2apip-ai-workspace$/, v => `PEER TEST AI Workspace ${v}`],
    ];

    // lucide "send"
    const SEND_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" '
        + 'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
        + '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937'
        + 'l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/></svg>';

    function updateId() {
        const match = location.pathname.match(UPDATE_PATH);
        return match ? match[1] : null;
    }

    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

    function productSection() {
        const main = document.querySelector('main') || document.body;
        return [...main.querySelectorAll('h5')].find(h => h.textContent.trim() === 'Product Analysis Results') || null;
    }

    // The message is read from the View tab (Product Analysis Results and the
    // header fields). If another tab (e.g. Edit) is open, switch to View and
    // wait for its product grids.
    async function ensureViewTab() {
        if (productSection()) return true;
        const viewTab = [...document.querySelectorAll('main [role="tab"]')].find(t => t.textContent.trim() === 'View');
        if (!viewTab) return false;
        viewTab.click();
        for (let waited = 0; waited < 15000; waited += 250) {
            const section = productSection();
            if (section && [...document.querySelectorAll('main .MuiDataGrid-root')]
                .some(grid => section.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING)) {
                await sleep(500); // let the grids fill in
                return true;
            }
            await sleep(250);
        }
        return !!productSection();
    }

    function pageTabs() {
        return [...document.querySelectorAll('main [role="tab"]')];
    }

    function selectedTab() {
        return pageTabs().find(t => t.getAttribute('aria-selected') === 'true') || null;
    }

    function clickTab(name) {
        const tab = pageTabs().find(t => t.textContent.trim() === name);
        if (!tab) return false;
        if (tab.getAttribute('aria-selected') !== 'true') tab.click();
        return true;
    }

    async function waitFor(fn, timeoutMs) {
        for (let waited = 0; waited <= timeoutMs; waited += 250) {
            const value = fn();
            if (value) return value;
            await sleep(250);
        }
        return null;
    }

    const MANUAL_RESULT_GROUP = '[role="radiogroup"][aria-label^="Manual test result for"]';

    // Per-product test results from the Edit tab. They are only shown while
    // the update is in its Testing step (the stepper can't be clicked), so
    // this returns null in any other step. Only reads: never touches a radio.
    async function readTestResults() {
        if (!clickTab('Edit')) return null;
        if (!await waitFor(() => document.querySelector('main .MuiStep-root'), 8000)) return null;
        if (!await waitFor(() => document.querySelector(MANUAL_RESULT_GROUP), 3000)) return null;
        await sleep(300); // let every product card render
        return [...document.querySelectorAll(MANUAL_RESULT_GROUP)].map(group => {
            let card = group.parentElement;
            while (card && !card.querySelector('h6')) card = card.parentElement;
            const label = card && [...card.querySelectorAll('p')]
                .find(p => p.textContent.trim() === 'Automated Test Result:');
            const automated = label ? [...label.parentElement.querySelectorAll('p')].pop().textContent.trim() : '';
            return {
                product: card ? card.querySelector('h6').textContent.trim() : '',
                automated,
                manual: group.querySelector('input[type="radio"]:checked')?.value || '',
            };
        });
    }

    // SUCCESS only when every product succeeded; otherwise PENDING. Only
    // rewrites the status lines buildPatchMessage() already printed.
    function applyTestResults(message, results) {
        if (!results || !results.length) return message;
        const staging = results.every(r => /^success$/i.test(r.automated)) ? 'SUCCESS' : 'PENDING';
        const manual = results.every(r => r.manual === 'success') ? 'SUCCESS' : 'PENDING';
        return message
            .replace(/^Staging build status: .*$/m, `Staging build status: ${staging}`)
            .replace(/^Manual Testing: .*$/m, `Manual Testing: ${manual}`);
    }

    // Distinct thread titles for the products on the page, in page order.
    function readPeerTestTitles() {
        const main = document.querySelector('main') || document.body;
        const section = productSection();
        if (!section) return [];
        const titles = [];
        main.querySelectorAll('h6').forEach(h6 => {
            if (!(section.compareDocumentPosition(h6) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
            const match = h6.textContent.trim().match(/^(\S+)\s+-\s+(\d+\.\d+\.\d+)/);
            if (!match) return;
            const entry = THREAD_TITLES.find(([pattern]) => pattern.test(match[1]));
            const title = entry && entry[1](match[2]);
            if (title && !titles.includes(title)) titles.push(title);
        });
        return titles;
    }

    // --- feedback ---------------------------------------------------------

    const TOAST_ID = 'patch-message-ext-toast';

    function toast(text, color, ms) {
        document.getElementById(TOAST_ID)?.remove();
        const el = document.createElement('div');
        el.id = TOAST_ID;
        el.textContent = text;
        Object.assign(el.style, {
            position: 'fixed', top: '16px', right: '16px', zIndex: '2147483647', padding: '10px 16px',
            borderRadius: '6px', background: color, color: '#fff', font: '14px/1.4 sans-serif',
            boxShadow: '0 4px 12px rgba(0,0,0,.4)', maxWidth: '480px', cursor: 'pointer',
        });
        el.addEventListener('click', () => el.remove());
        document.body.appendChild(el);
        if (ms) setTimeout(() => el.remove(), ms);
    }

    async function copy(text) {
        try {
            await navigator.clipboard.writeText(text);
        } catch (err) {
            const area = document.createElement('textarea');
            area.value = text;
            Object.assign(area.style, { position: 'fixed', opacity: '0' });
            document.body.appendChild(area);
            area.select();
            document.execCommand('copy');
            area.remove();
        }
    }

    // --- posting ----------------------------------------------------------

    function setBusy(button, busyLabel) {
        button.disabled = !!busyLabel;
        button.classList.toggle('Mui-disabled', !!busyLabel);
        button.style.opacity = busyLabel ? '0.6' : '';
        button.querySelector('[data-label]').textContent = busyLabel || 'Post to Thread';
    }

    async function post(button, title, message) {
        title = title.replace(/\s+/g, ' ').trim();
        if (!/^PEER TEST \S/i.test(title)) {
            toast('The thread title must start with "PEER TEST ".', '#c62828', 4000);
            return;
        }
        const updateUrl = `${location.origin}/engineering/umt/updates/${updateId()}`;
        setBusy(button, 'Posting…');
        try {
            const reply = await chrome.runtime.sendMessage({ type: 'post-to-peer-test', title, message, updateUrl });
            if (!reply || !reply.ok) throw new Error(reply ? reply.error : 'no response from the extension');
        } catch (err) {
            toast(`Could not post to "${title}": ${err.message}. The message is on your clipboard.`, '#c62828');
        } finally {
            setBusy(button, null);
        }
    }

    // --- title menu (several or no titles) ---------------------------------

    const MENU_ID = 'patch-message-ext-menu';

    function closeMenu() {
        document.getElementById(MENU_ID)?.remove();
    }

    function showMenu(button, titles, onPick) {
        closeMenu();
        const rect = button.getBoundingClientRect();
        const menu = document.createElement('div');
        menu.id = MENU_ID;
        Object.assign(menu.style, {
            position: 'fixed', top: `${rect.bottom + 6}px`, left: `${rect.left}px`, zIndex: '2147483647',
            background: '#1e2230', color: '#e6e6e6', border: '1px solid #3a3f4f', borderRadius: '8px',
            boxShadow: '0 8px 24px rgba(0,0,0,.45)', padding: '6px', minWidth: '280px', font: '14px/1.4 sans-serif',
        });

        const heading = document.createElement('div');
        heading.textContent = titles.length ? 'Post to which thread?' : 'Thread title';
        Object.assign(heading.style, { padding: '4px 8px', opacity: '0.7', fontSize: '12px' });
        menu.appendChild(heading);

        titles.forEach(title => {
            const item = document.createElement('div');
            item.textContent = title;
            Object.assign(item.style, { padding: '6px 8px', borderRadius: '4px', cursor: 'pointer' });
            item.addEventListener('mouseenter', () => { item.style.background = '#2c3245'; });
            item.addEventListener('mouseleave', () => { item.style.background = ''; });
            item.addEventListener('click', () => { closeMenu(); onPick(title); });
            menu.appendChild(item);
        });

        if (!titles.length) {
            const form = document.createElement('form');
            Object.assign(form.style, { display: 'flex', gap: '6px', padding: '4px' });
            const input = document.createElement('input');
            input.value = 'PEER TEST ';
            Object.assign(input.style, {
                flex: '1', background: '#11141d', color: '#e6e6e6', border: '1px solid #3a3f4f',
                borderRadius: '4px', padding: '6px 8px', font: 'inherit',
            });
            const go = document.createElement('button');
            go.type = 'submit';
            go.textContent = 'Post';
            Object.assign(go.style, {
                background: 'transparent', color: '#f44336', border: '1px solid #f44336',
                borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', font: 'inherit',
            });
            form.append(input, go);
            form.addEventListener('submit', event => { event.preventDefault(); closeMenu(); onPick(input.value); });
            menu.appendChild(form);
            setTimeout(() => { input.focus(); input.setSelectionRange(input.value.length, input.value.length); });
        }

        document.body.appendChild(menu);
        const outside = event => {
            if (!menu.contains(event.target) && !button.contains(event.target)) {
                closeMenu();
                document.removeEventListener('mousedown', outside, true);
            }
        };
        document.addEventListener('mousedown', outside, true);
        document.addEventListener('keydown', function onKey(event) {
            if (event.key === 'Escape') {
                closeMenu();
                document.removeEventListener('keydown', onKey, true);
            }
        }, true);
    }

    async function onClick(event) {
        event.preventDefault();
        event.stopPropagation();
        const button = event.currentTarget;
        if (button.disabled) return;
        if (document.getElementById(MENU_ID)) {
            closeMenu();
            return;
        }

        // Read the test results on the Edit tab, build the message on the View
        // tab, then go back to the tab the user was on.
        const startTab = selectedTab()?.textContent.trim();
        let message;
        let results = null;
        setBusy(button, 'Reading…');
        try {
            results = await readTestResults().catch(err => {
                console.warn('patch-message: could not read the test results:', err);
                return null;
            });
            if (!await ensureViewTab()) {
                toast('Could not open the View tab of the update - open it and try again.', '#c62828', 5000);
                return;
            }
            message = applyTestResults(window.buildPatchMessage(), results);
        } catch (err) {
            toast(`Could not build the patch message: ${err.message}`, '#c62828', 5000);
            return;
        } finally {
            if (startTab && startTab !== 'View') clickTab(startTab);
            setBusy(button, null);
        }
        if (results) console.log('patch-message: test results', results);
        await copy(message);

        const titles = readPeerTestTitles();
        if (titles.length === 1) {
            post(button, titles[0], message);
        } else {
            showMenu(button, titles, title => post(button, title, message));
        }
    }

    // --- button -----------------------------------------------------------

    function findSubscribe() {
        return [...document.querySelectorAll('main button')]
            .find(b => !b.hasAttribute(BUTTON_ATTR) && /^(un)?subscribe$/i.test(b.textContent.trim()));
    }

    // The Subscribe button's look, without its React handlers.
    function createButton(subscribe) {
        const button = subscribe.cloneNode(true);
        button.setAttribute(BUTTON_ATTR, '');
        button.removeAttribute('id');
        // Subscribe renders disabled while the page loads its subscription
        // state; don't copy that.
        button.disabled = false;
        button.removeAttribute('disabled');
        button.removeAttribute('aria-disabled');
        button.classList.remove('Mui-disabled');
        button.tabIndex = 0;
        button.style.marginLeft = '8px';
        button.style.whiteSpace = 'nowrap';
        const icon = button.querySelector('svg');
        if (icon) icon.outerHTML = SEND_ICON;
        // Replace the label (the button's own text nodes) with one span.
        [...button.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).forEach(n => n.remove());
        const label = document.createElement('span');
        label.setAttribute('data-label', '');
        label.textContent = 'Post to Thread';
        button.appendChild(label);
        button.querySelectorAll('.MuiTouchRipple-root').forEach(el => el.remove());
        button.addEventListener('click', onClick);
        return button;
    }

    function ensureButton() {
        if (!updateId()) return;
        if (document.querySelector(`button[${BUTTON_ATTR}]`)) return;
        const subscribe = findSubscribe();
        if (!subscribe) return;
        // Subscribe sits in a flex-row span inside the title's h2; going right
        // after it in that span keeps both on the title's line.
        subscribe.insertAdjacentElement('afterend', createButton(subscribe));
    }

    let scheduled = false;
    new MutationObserver(() => {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => {
            scheduled = false;
            ensureButton();
        });
    }).observe(document.body, { childList: true, subtree: true });
    ensureButton();

    window.__patchMessageExt = { readPeerTestTitles, readTestResults, applyTestResults };
})();
