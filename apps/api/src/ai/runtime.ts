import type { AiModel, AiProviderId, AiProviderInfo, DataEnvironment } from "@the-plan/contracts";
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
import { isAuditDatabaseName } from "../environment.js";

/** Sprint 05.8 · coincide con l'ambiente canonico dei dati (src/environment.ts). */
export type AiEnvironment = DataEnvironment;

/** Sprint 08 · identità dell'esecuzione: risposta e chiave dell'invio (Interrompi mirato). */
export interface ActiveStream { controller: AbortController; messageId: string; idempotencyKey?: string }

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
  /** Ambiente canonico deciso all'avvio. Assente (solo test): rilevato dal nome del database (`audit` → test). */
  environment?: DataEnvironment;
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

  const realProviders = (selectedVault: SecretVault) => {
    auth = new ChatGptAuth(pool, selectedVault, fetchImpl, options.now, options.callbackPort);
    providers.set("openai-chatgpt-plan", new ChatGptPlanProvider(auth, fetchImpl));
    api = new OpenAiApiProvider({
      apiSecret: async (id) => {
        const secret = await selectedVault.read<ApiSecret>(id);
        if (!secret?.apiKey) throw new AiError("credentials_missing", "Chiave API mancante: inseriscila nelle impostazioni della connessione.", { httpStatus: 401, connectionStatus: "credentials_expired" });
        return secret;
      },
    }, fetchImpl);
    providers.set("openai-api", api);
  };

  if (environment === "demo" || (options.environment === "test" && !options.vault)) {
    // Demo e test dichiarati dal server: solo simulatore, vault disattivato (mai le credenziali personali).
    vault = new DisabledVault();
    mock = options.mock instanceof MockProvider ? options.mock : new MockProvider();
    providers.set("mock", mock);
  } else if (environment === "live") {
    // Collaudo live: provider reali su database di prova; il vault è quello dedicato (THE_PLAN_SECRETS_DIR, verificato all'avvio).
    vault = options.vault ?? lazyFileVault();
    realProviders(vault);
  } else {
    vault = options.vault ?? lazyFileVault();
    realProviders(vault);
    if (options.environment === "test") {
      // Test con vault e provider finti iniettati.
      mock = options.mock instanceof MockProvider ? options.mock : new MockProvider();
      providers.set("mock", mock);
    } else if (options.environment === undefined) {
      // Solo test che creano il runtime senza dichiarare l'ambiente: `audit` diventa test, il simulatore resta su richiesta.
      const wantsMock = options.mock === true || options.mock instanceof MockProvider || (options.mock === undefined && process.env.THE_PLAN_AI_MOCK === "1");
      const candidate = options.mock instanceof MockProvider ? options.mock : new MockProvider();
      // Asincrona: un database assente o vietato non interrompe la costruzione dell'app.
      ready = Promise.resolve().then(() => pool.query<{ db: string }>("select current_database() as db")).then(({ rows }) => {
        if (!isAuditDatabase(rows[0]?.db)) return;
        environment = "test"; runtime.environment = "test";
        if (wantsMock) { mock = candidate; providers.set("mock", candidate); runtime.mock = candidate; }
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
  return isAuditDatabaseName(name);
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
