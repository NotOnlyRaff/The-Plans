import type { AiModel, AiProviderId, AiProviderInfo } from "@the-plan/contracts";
import type { Pool } from "pg";
import { ChatGptAuth } from "./auth.js";
import { AiError } from "./errors.js";
import { ChatGptPlanProvider } from "./providers/chatgptPlan.js";
import { MockProvider } from "./providers/mock.js";
import { OpenAiApiProvider, type ApiSecret } from "./providers/openaiApi.js";
import type { AiProvider } from "./providers/types.js";
import type { FetchLike } from "./responses.js";
import type { ContextComposer } from "./agency/context.js";
import { readSetting } from "./store.js";
import { DisabledVault, FileVault, type SecretVault } from "./vault.js";

export type AiEnvironment = "personal" | "demo" | "test";

export interface ActiveStream { controller: AbortController; messageId: string }

export interface AiRuntime {
  environment: AiEnvironment;
  readonly vault: SecretVault;
  readonly providers: Map<AiProviderId, AiProvider>;
  readonly auth: ChatGptAuth | null;
  readonly api: OpenAiApiProvider | null;
  mock: MockProvider | null;
  readonly streams: Map<string, ActiveStream>;
  readonly modelCache: Map<string, { models: AiModel[]; fetchedAt: string; identity: string }>;
  readonly startedAt: Date;
  /** Sprint 05.3 · Context Engine (branch Mind) collegato dal composition root; assente = fallback del contratto. */
  context: ContextComposer | null;
  /** Sola lettura: l'ambiente di test con simulatore è ammesso solo su un database chiamato `audit`. */
  ready: Promise<void>;
  close(): void;
}

export interface AiRuntimeOptions {
  environment?: "personal" | "demo";
  vault?: SecretVault;
  fetchImpl?: FetchLike;
  /** Simulatore: solo test. Con `true` (o THE_PLAN_AI_MOCK=1) è attivato solo se il database è `audit`. */
  mock?: MockProvider | boolean;
  callbackPort?: number;
  now?: () => number;
  /** Sprint 05.3 · adattatore verso composeContext del branch Mind (assente = solo messaggio corrente). */
  context?: ContextComposer;
}

/**
 * Fabbrica dei provider. Demo: solo simulatore, vault mai aperto. Personale: ChatGPT (preferenziale) e OpenAI API
 * (registrata ma utilizzabile solo dopo abilitazione esplicita). Nessun fallback automatico fra modalità.
 */
export function createAiRuntime(pool: Pool, options: AiRuntimeOptions = {}): AiRuntime {
  const fetchImpl = options.fetchImpl ?? ((input: string, init?: RequestInit) => fetch(input, init));
  const providers = new Map<AiProviderId, AiProvider>();
  let environment: AiEnvironment = options.environment ?? "personal";
  let vault: SecretVault;
  let auth: ChatGptAuth | null = null;
  let api: OpenAiApiProvider | null = null;
  let mock: MockProvider | null = null;
  let ready: Promise<void> = Promise.resolve();

  if (environment === "demo") {
    vault = new DisabledVault();
    mock = options.mock instanceof MockProvider ? options.mock : new MockProvider();
    providers.set("mock", mock);
  } else {
    vault = options.vault ?? lazyFileVault();
    auth = new ChatGptAuth(pool, vault, fetchImpl, options.now, options.callbackPort);
    providers.set("openai-chatgpt-plan", new ChatGptPlanProvider(auth, fetchImpl));
    api = new OpenAiApiProvider({
      apiSecret: async (id) => {
        const secret = await vault.read<ApiSecret>(id);
        if (!secret?.apiKey) throw new AiError("credentials_missing", "Chiave API mancante: inseriscila nelle impostazioni della connessione.", { httpStatus: 401, connectionStatus: "credentials_expired" });
        return secret;
      },
    }, fetchImpl);
    providers.set("openai-api", api);
    const wantsMock = options.mock === true || options.mock instanceof MockProvider || (options.mock === undefined && process.env.THE_PLAN_AI_MOCK === "1");
    if (wantsMock) {
      const candidate = options.mock instanceof MockProvider ? options.mock : new MockProvider();
      ready = pool.query<{ db: string }>("select current_database() as db").then(({ rows }) => {
        if (isAuditDatabase(rows[0]?.db)) { mock = candidate; providers.set("mock", candidate); environment = "test"; runtime.mock = candidate; runtime.environment = "test"; }
      }).catch(() => undefined);
    }
  }

  const runtime = {
    environment, vault, providers, auth, api, mock, ready,
    streams: new Map<string, ActiveStream>(),
    modelCache: new Map<string, { models: AiModel[]; fetchedAt: string; identity: string }>(),
    startedAt: new Date(),
    context: options.context ?? null,
    close() {
      auth?.close();
      for (const stream of this.streams.values()) stream.controller.abort();
    },
  } as AiRuntime;
  return runtime;
}

/** Database usa e getta per test: `audit` oppure `audit_<branch>` (contratto parallelo Sprint 05). */
export function isAuditDatabase(name: string | undefined) {
  return typeof name === "string" && /^audit(?:_[a-z]+)?$/u.test(name);
}

/** Il vault su file viene creato (e la cartella verificata) solo al primo utilizzo reale. */
function lazyFileVault(): SecretVault {
  let instance: FileVault | null = null;
  const get = () => (instance ??= new FileVault());
  return {
    kind: "dpapi",
    read: (id) => get().read(id),
    write: (id, value) => get().write(id, value),
    remove: (id) => get().remove(id),
    hostId: () => get().hostId(),
  };
}

export async function providerInfo(pool: Pool, runtime: AiRuntime): Promise<AiProviderInfo[]> {
  const apiEnabled = await readSetting(pool, "openai_api_enabled", false);
  return [...runtime.providers.values()].map((provider) => ({
    id: provider.id,
    label: provider.label,
    enabled: provider.id !== "openai-api" || apiEnabled,
    disabledReason: provider.id === "openai-api" && !apiEnabled ? "Disattivata di default: abilitala esplicitamente nelle impostazioni (consumo a pagamento)." : undefined,
    capabilities: { ...provider.capabilities, reasoningEfforts: [...provider.capabilities.reasoningEfforts] },
  }));
}
