# Patch Message Chrome Extension

Adds a **Post to Thread** button next to **Subscribe** on UMT update pages. The button builds the patch message
(the same one the [`pm` bookmarklet](../patch-message/ReadMe.md) makes) and adds it to the update's peer test
thread in the **APIM Patch - Rotation** Google Chat space. In the posted message, the number in `U2: <id>` links
to the update page. The extension never sends anything: you review the reply and press Enter.

## Install

1. Open `chrome://extensions` and turn on **Developer mode** (top right).
2. Click **Load unpacked** and select this `patch-message-extension/` folder.
3. Reload any UMT tabs that are already open.

After pulling changes, click the reload icon on the extension's card in `chrome://extensions`, then reload the
UMT tabs.

## Use

1. Open the update in UMT (`https://one.choreolabs.com/engineering/umt/updates/<id>`).
2. Click **Post to Thread** next to **Subscribe**.
   - It reads the test results on the **Edit** tab, builds the message on the **View** tab, then returns to the tab
     you were on.
   - The message is copied to your clipboard as a fallback.
   - **Status lines** come from the Edit tab's results for every applicable product. A line is `SUCCESS` only when
     all products are successful; otherwise it stays `PENDING`.
     - `Staging build status` follows "Automated Test Result".
     - `Manual Testing` follows "Manual Test Result".
     - UMT shows these results only while the update is in the Testing step. In any other step both lines stay
       `PENDING`.
3. The thread title comes from the products under Product Analysis Results:

   | Product | Thread |
   |---|---|
   | `wso2am`, `wso2am-acp`, `wso2am-tm`, `wso2am-universal-gw` | `PEER TEST <version>` |
   | `wso2apip-api-gateway`, `wso2apip-ai-gateway` | `PEER TEST API / AI GATEWAY <version>` |
   | `wso2apip-api-portal` | `PEER TEST API Portal <version>` |
   | `wso2apip-ai-workspace` | `PEER TEST AI Workspace <version>` |

   - If the update maps to more than one thread, a menu lets you pick one.
   - If it maps to none, the menu asks for the title.
4. In the space tab, the extension looks for the newest message with that title, scrolling up if needed.
   Matching ignores case, `-`, `/` and spacing, so `PEER TEST - AI Workspace 1.0.0` matches too.
   - If that message has no ✅ reaction, it's the active thread: the extension opens it, puts the message in the
     reply box and shows a green banner. Review the reply and press Enter.
   - If that message has a ✅ reaction (the peer test is done) or there is none, the extension drafts the title in
     the space's message box. Press Enter to start the thread, and the extension then puts the description in the
     new thread's reply box.

## Maintenance

- **The message format** comes from `../patch-message/patch-message.js`, the bookmarklet's script.
  `patch-message.js` in this folder is a generated copy of it with one added line, which stops the auto-copy when
  the extension loads it. After changing the original, run `python3 sync-patch-message.py` and reload the
  extension. The bookmarklet itself is unaffected.
- **Thread titles** are set in `THREAD_TITLES` in `umt.js`.
- **Page selectors:** the Google Chat selectors are in `SELECTORS` at the top of `chat.js`. The UMT button is
  placed by `findSubscribe()` / `ensureButton()` in `umt.js`.
- **Testing:** to try changes without touching the real space, set `SPACE_ID` in `background.js` to a private
  test space.
