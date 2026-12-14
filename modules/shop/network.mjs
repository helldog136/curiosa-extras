// Shop (beta): the contract `shop.network` v1 (T-088 lot T2), OFFERED by the shop to ONE module: shop-custom-items, the workshop part when it becomes a module
// of its own. The methods are exactly those of host.mjs (the closed list, with their inputs and outputs, is written at the head of host.mjs); this file only adds
// the gate: the core (0.48.0) tells a service method which module instance calls (third argument `caller`, set by the core from its own registry, never from
// the arguments). Every method answers { ok: false, reason: "denied" } to any caller that is not an instance of shop-custom-items, and to a call without a caller
// (an older core): nothing is read, written or signed for it. A service call carries no right of a person (ctx.can is false): nothing here needs one.
// The key stays in the shop and nothing returns it. What the shop signs for the caller: `signQuote` signs ONE quote (fixed fields) and answers its signature;
// `send` puts in the outbox one message of five ops (order.answer, order.state, order.settle, erase.receipt, design.answer) whose body the caller gives, and the
// shop signs and sends it later, answering no signature. The emergency stop of the network, its signed-message limits and the suspension stay in
// the shop (pairing.mjs) and hold for the workshop part too.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const H = await import(`./host.mjs${v}`);

/** The name and version of the contract. */
export const SERVICE = "shop.network";
export const VERSION = 1;
/** The only module allowed to call it. */
export const CALLER_MODULE = "shop-custom-items";
/** The answer to any other caller. */
export const DENIED = Object.freeze({ ok: false, reason: "denied" });

/** Is this caller an instance of shop-custom-items? (`caller` comes from the core: { kind: "module", id, instance, instanceId } or { kind: "core" }.) */
export const allowed = (caller) => caller !== null && typeof caller === "object" && caller.kind === "module" && caller.id === CALLER_MODULE;

/** The methods of the service `shop.network`: the host's, each behind the caller gate. */
export const service = Object.freeze(Object.fromEntries(H.METHODS.map((name) => [name, async (ctx, args, caller) => (allowed(caller) ? H.host[name](ctx, args) : DENIED)])));
export const METHODS = H.METHODS;
