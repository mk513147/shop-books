# Monthly report on WhatsApp

There are two ways to send the monthly report on WhatsApp.

## 1. Share it yourself (no setup)

*Reports → Monthly summary → Share on WhatsApp* (owner and managers; also on *Reports → Send report*). The app shows the message, opens WhatsApp with it, and you choose the person or group and press send.

## 2. Automatic sending (needs a Meta business account)

The server sends the previous month's headline figures on the day and time set in *Reports → Send report*, to every WhatsApp number in the recipient list. It uses the same scheduler, history and retry rules as the e-mail report. The Excel file is only attached to e-mails.

It uses Meta's official WhatsApp Business Cloud API. Unofficial "WhatsApp Web" automation is deliberately not used: WhatsApp can block the phone number.

### Set up Meta

1. On [developers.facebook.com](https://developers.facebook.com) create an app with the WhatsApp use case, and open **API Setup**.
2. Add a sending number. Use a number that is **not** already used in the WhatsApp or WhatsApp Business app. Copy its **Phone number ID** (this is not the phone number).
3. In WhatsApp Manager create a message template:
   - Name `monthly_shop_report`, category **Utility**, language **English** (`en`), variables as numbers.
   - Body, copied exactly (Meta asks for a sample value for each variable):

```text
Monthly report for {{1}}, {{2}}.

*Expenses in the month*
Total expenses: {{3}}
Paid at purchase: {{4}}
Still payable on these expenses: {{5}}
Payments made to suppliers: {{6}}

*Balances right now*
Payable to suppliers: {{7}}
Customer dues to collect: {{8}}
Customer advances held: {{9}}

These figures are the transactions recorded in the shop's books. Customer dues and advances are not sales or income.
```

4. Wait until Meta approves the template.
5. In Business Settings create a **system user**, give it the app and the WhatsApp account, and generate a token with `whatsapp_business_messaging` and `whatsapp_business_management`. Note when it expires; an expired token shows as a failed delivery.
6. Meta charges per delivered template message. Check the current India price on Meta's [pricing page](https://developers.facebook.com/docs/whatsapp/pricing).
7. Every recipient must have agreed to receive these messages (Meta's rule).

### Set up the server

1. Apply migration `0022_whatsapp_report_recipients` **before** starting the new server version.
2. Set these on the server (never in the repository):

| Variable | Value |
|---|---|
| `WHATSAPP_PROVIDER` | `meta` |
| `WHATSAPP_PHONE_NUMBER_ID` | the Phone number ID from step 2 |
| `WHATSAPP_ACCESS_TOKEN` | the system user token (secret) |
| `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANGUAGE` | only if different from `monthly_shop_report`, `en` |
| `WHATSAPP_API_VERSION` | only to change from `v27.0` |
| `REPORT_SCHEDULER_ENABLED` | `true` (`render.yaml` sets it to `false`) |

3. In the app add the WhatsApp number, then switch on **Send monthly reports**. E-mail recipients still fail until an e-mail provider is configured.

The server must be running at or after the chosen time; a missed run is sent when it is next awake.

### What the results mean

- **Accepted by provider**: WhatsApp accepted the message. The app does not receive delivery receipts.
- **Retry scheduled**: a temporary problem; nothing was sent.
- **Failed**: the reason is shown. If WhatsApp did not answer, the message may have arrived, so it is never repeated automatically.
