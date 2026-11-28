# Install Ayuvox on a phone

Open the deployed HTTPS workspace in a mobile browser. A private deployment also requires access to that host. Opening localhost on a phone refers to the phone itself. A laptop preview is useful for development but does not give another device a working installation URL.

**iPhone.** Open the workspace in Safari, choose Share and select Add to Home Screen. If Safari shows Open as Web App, enable it before tapping Add. Return to the Home Screen and open Ayuvox. [Apple installation instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios)

**Android.** In Chrome, open the workspace, tap the browser menu, choose Add to home screen and use Install when available. Some browser versions offer a shortcut. The browser controls whether and when to promote installation. [Chrome installation instructions](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en), [Chrome installability criteria](https://web.dev/articles/install-criteria)

The home screen icon opens the browser-based workspace in standalone mode on supporting browsers. An internet connection is required for authentication and saved care records. No service worker caches clinical data. If the installed app has a separate cookie store, sign in again or start a synthetic demo in that context.

## Check a demonstration phone

1. Open Ayuvox from its installed icon and check that the role menu and the central Talk button remain reachable at the phone's default text size.
2. Start a check-in with fictional details, grant microphone permission, hear a question, speak an answer and review the final text before submission. Verify English, Hindi or Bengali separately on each device used.
3. Deny microphone access, focus the command field and test OS dictation or type an instruction. Confirm the preview and application still work after reopening the installed app.

The automated suite checks the app manifest, actual PNG dimensions, routes, content types, public sharing metadata and workspace indexing exclusions. Physical iPhone and Android installation, microphone input and audio output require separate device verification.

## Discovery and sharing

Share the deployed origin followed by `/about` for the app access and installation page. This page contains no patient examples or workspace data. Its canonical and share links use the serving origin. The sitemap includes only that URL. The app entry and API replies carry noindex, and workspace data still requires the app's authorization checks. A private deployment's host access controls also govern the information page. No public indexing or search ranking has been verified.
