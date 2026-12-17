# Security Policy

## Supported versions

| Version | Supported |
|---|---|
| 1.0.x (live at bayzo-seven.vercel.app) | ✅ |
| Older / pre-release | ❌ |

## Reporting a vulnerability

**Please do not open a public GitHub issue for security problems.**

Report privately to the maintainer, **Mohammed Arif
([@Arifcodes11](https://github.com/Arifcodes11))**, via GitHub's private
vulnerability reporting on this repository
(*Security → Report a vulnerability*), or by direct message on GitHub.

Please include:

- A description of the issue and its impact
- Steps to reproduce (endpoint, request, account role used)
- Any proof-of-concept, logs or screenshots (redact personal data)

We aim to acknowledge reports within **72 hours** and to ship a fix or a
mitigation plan within **14 days** for confirmed issues. Please give us a
reasonable window to fix before public disclosure, and we will credit you in
the release notes if you wish.

## Scope & good practice

- Test only against your own account and demo data. Do not access, modify or
  exfiltrate other users' data, and do not run denial-of-service tests against
  the live free-tier deployment.
- Secrets (JWT secret, database/Redis/Kafka credentials, Gemini API key) live
  only in hosting dashboards — never in this repo. If you find a committed
  secret, report it privately as above so it can be rotated.
- Payments are UPI QR with manual UTR confirmation; never share your UPI PIN
  with anyone — Bayzo will never ask for it.

Thank you for helping keep Bayzo drivers and deck owners safe.
