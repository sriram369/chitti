# Usage data and diagnostics

Chitti sends no usage data, error reports or diagnostics. **Settings → General** says so under **Telemetry**. The [privacy page](../../PRIVACY.md) lists what does leave your computer and why.

## For people who build Chitti themselves

The code can send usage events to a server you run. It stays off until you start the server with `CHITTI_TELEMETRY_HOST` set to that server's address. Settings then shows three levels, **Off** (the default), **Minimal** and **Full**, and the environment variables below apply.

- `CHITTI_TELEMETRY_TIER=off|minimal|full` chooses and locks the level.
- `CHITTI_TELEMETRY_ENABLED=false` or `DO_NOT_TRACK=1` turns it off and locks it.
- A [managed policy](./managed-policy.md#other-capabilities) can turn it off with `"telemetry": false`.

[Product analytics](../internals/08_product-analytics.md) describes the events.

## Environment variables and managed policies

Policy comes first, then `DO_NOT_TRACK`, `CHITTI_TELEMETRY_ENABLED=false`, `CHITTI_TELEMETRY_TIER`, `CHITTI_TELEMETRY_ENABLED=true`, CI detection, and last the saved setting.

## Export diagnostics to your own OpenTelemetry receiver

This sends traces, metrics and logs to a receiver that you run. It is off until you enter an address, and nothing else turns it on.

Open **Settings → Maintenance → Diagnostics** (per environment), enter OTLP HTTP endpoints (for example `http://localhost:4318/v1/traces`), save, and restart the server. Use **Test** to check the connection.

`CHITTI_OTLP_*_URL` and the standard `OTEL_EXPORTER_OTLP_*` variables override saved settings. For auth and protobuf, use `CHITTI_OTLP_HEADERS` / `CHITTI_OTLP_PROTOCOL=http/protobuf` or the standard `OTEL_EXPORTER_OTLP_*` equivalents.

Saved endpoints are sent without headers. For a receiver that needs auth headers, set its endpoint with `CHITTI_OTLP_*_URL` plus `CHITTI_OTLP_HEADERS`, or with `OTEL_EXPORTER_OTLP_ENDPOINT` / `OTEL_EXPORTER_OTLP_<SIGNAL>_ENDPOINT` plus the matching `OTEL_EXPORTER_OTLP_[<SIGNAL>_]HEADERS`.
