# Sportive Hub membership passes

Both flows start at [My wallet](https://admin.sportive-hub.com/portal/wallet) with the member signed in. These are rewards cards. The QR is the staff scanner URL for the membership code. It contains no sign-in token. Keep pass links and downloads private.

## Before a phone test

1. Use a fictional test membership and confirm the staff scanner finds it from the PWA.
2. Set `APP_URL` to the public HTTPS origin of the matching PWA. Confirm that `/icons/icon-512.png` is public. The logo, pass links and QR depend on this origin.
3. In Hostinger, choose the matching website, then Node.js → Environment variables. Add the variables for one provider at a time. Preserve existing values, especially database and authentication settings. The hosting API masks values and replacing the entire set can break the site.
4. Paste PEM values with line breaks encoded as literal `\n`, without wrapping quotes. Keep all keys in server settings and an approved secret store. Never commit them, add a `NEXT_PUBLIC_` prefix, include them in a deployment archive or share them in a support message.
5. Save the settings, wait for the app to restart, and reopen the wallet. The provider buttons appear on compatible devices only. Use the signed-in `GET /api/me/wallet` response to check `appleWallet.configured` and `googleWallet.configured`. These flags check local settings. Only a phone save verifies provider acceptance.

## Apple Wallet

1. In [Apple Developer](https://developer.apple.com/help/account/capabilities/create-wallet-identifiers-and-certificates/), register a Pass Type ID for this programme or use the existing one. Create its certificate with a new signing request and keep the matching private key secure. An Apple Pay merchant certificate will not work.
2. Set `APPLE_WALLET_PASS_TYPE_ID` to the exact Pass Type ID, `APPLE_WALLET_TEAM_ID` to its team, `APPLE_WALLET_CERT_PEM` to the issued certificate and `APPLE_WALLET_KEY_PEM` to the matching RSA key. Set `APPLE_WALLET_KEY_PASSPHRASE` only for an encrypted server key. Set `APPLE_WALLET_WWDR_PEM` to the [Apple WWDR G4 intermediate](https://www.apple.com/certificateauthority/AppleWWDRCAG4.cer) in PEM format. Check the validity dates and renew before expiry.
3. On iPhone, tap **Add to Apple Wallet**, then **Add** in the native sheet. If the installed web app cannot open the pass, open My wallet in Safari and sign in there. The authenticated link returns a non-cacheable `application/vnd.apple.pkpass` file.
4. Open Wallet and compare the membership code and QR with the PWA. The reverse links to current points and stamps in the PWA. Reissuing a card uses the same serial number. This card has no Apple push update service.

## Google Wallet

1. Enable the [Google Wallet API](https://console.cloud.google.com/apis/library/walletobjects.googleapis.com) in the server's Google Cloud project. Create a dedicated service account and protect its JSON key. It needs no project Owner or Editor role.
2. In the [Google Pay & Wallet Console](https://pay.google.com/business/console) select the correct issuer. Add the service account email as a Developer. For demo mode add the phone's Google account under Google Wallet API → Manage → Set up test accounts. Demo passes display **[TEST ONLY]**.
3. Set `GOOGLE_WALLET_ISSUER_ID` to the numeric Wallet issuer ID, `GOOGLE_WALLET_SA_EMAIL` to the JSON `client_email`, and `GOOGLE_WALLET_SA_PRIVATE_KEY` to the JSON `private_key`. Keep each business on its own issuer and credentials.
4. On Android tap **Add to Google Wallet**, select the authorized account and save. The server creates or refreshes a loyalty class and a per-member object on request, before the user confirms. The signed link only references the object ID. If a link has expired, tap again.
5. Confirm the member code, scan the QR and check the balance. Add points to the test account in the dashboard, check for the updated balance in Wallet, then reverse the test adjustment. Try adding the pass again and check it reuses the same card. Updates run after the database commits. A failed network update does not undo points. Opening the save flow again refreshes the object.

A save-link audit entry records issuance. The app has no callback confirming the final tap in either wallet. A Google authorization error can indicate a disabled API, a revoked key, or missing access on this issuer. Check the issuer, service account and test account separately. Avoid logging API responses, JWTs or member codes.

## Offline verification

Run `npx tsx e2e/apple-pass.test.ts` and `npx tsx e2e/google-pass.test.ts` from `platform/`. These use disposable credentials and a mocked Google API. The [Google Wallet button](https://developers.google.com/wallet/retail/loyalty-cards/resources/brand-guidelines) is the supplied English web SVG. Confirm the platform branding and programme requirements before public release.
