import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as Schema from "effect/Schema";

export class ProviderDriverError extends Schema.TaggedError<ProviderDriverError>()(
  "ProviderDriverError",
  {
    driver: ProviderDriverKind,
    instanceId: ProviderInstanceId,
    detail: Schema.String,
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    return `Provider driver '${this.driver}' failed to create instance '${this.instanceId}': ${this.detail}`;
  }
}

export class ProviderCredentialError extends Schema.TaggedError<ProviderCredentialError>()(
  "ProviderCredentialError",
  {
    operation: Schema.Literals(["get", "set", "remove"]),
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Could not ${this.operation} stored provider credentials.`;
  }
}

/** Why an account app gave no answer. `refused` is the app's own no, with its words. */
export class ProviderAccountAppReadError extends Schema.TaggedError<ProviderAccountAppReadError>()(
  "ProviderAccountAppReadError",
  {
    reason: Schema.Literals([
      "signed_out",
      "not_connected",
      "unsupported",
      "unreachable",
      "refused",
    ]),
    detail: Schema.String,
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    return `The account app gave no answer (${this.reason}): ${this.detail}`;
  }
}
