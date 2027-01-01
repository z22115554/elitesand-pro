(function(create) {
  if (typeof module === "object" && module.exports) module.exports = create();
  else window.AlertEvents = create();
})(function() {
  "use strict";
  const state = ["title", "unit", "current", "target", "progress", "total", "delta", "level", "remaining", "phase", "winner"];
  const specs = {
    sub: { label: "alertShow.simSub", fields: [] },
    resub: { label: "alertShow.simResub", fields: ["months", "message"], metric: "months" },
    gift: { label: "alertShow.simGift", fields: ["count"], metric: "count" },
    follow: { label: "alertShow.simFollow", fields: [] },
    raid: { label: "alertShow.simRaid", fields: ["viewers"], metric: "viewers" },
    donation: { label: "alertDesign.donation", fields: ["amount", "message"], metric: "amount" },
    bits: { fields: ["bits", "message", "title", "key"], metric: "bits", variants: ["cheer", "power_up", "custom_power_up"] },
    reward: { fields: ["title", "points", "message", "key"], metric: "points" },
    firstChat: { fields: ["message", "title"] },
    chat: { fields: ["message", "key", "title"] },
    custom: { fields: ["title", "count", "message", "key", "amount"], metric: "count" },
    membership: { fields: ["title", "months", "message", "key"], metric: "months", variants: ["newSponsorEvent", "memberMilestoneChatEvent"] },
    superchat: { fields: ["amount", "message", "title", "key"], metric: "amount", variants: ["superChatEvent", "superStickerEvent"] },
    goal: { fields: state, metric: "current", mode: "goal" },
    milestone: { fields: [...state, "milestone"], metric: "milestone", mode: "stage" },
    credits: { fields: [...state, "page", "pages", "people"], metric: "people", mode: "stage" },
    hype: { fields: state, metric: "level", mode: "activity" },
    twitchGoal: { fields: [...state, "key"], metric: "current", mode: "activity" },
    poll: { fields: state, metric: "total", mode: "activity" },
    prediction: { fields: state, metric: "total", mode: "activity" }
  };
  const events = Object.keys(specs);
  const native = events.filter((id) => specs[id].label);
  const activities = events.filter((id) => specs[id].mode === "activity");
  const inputs = events.filter((id) => !specs[id].mode);
  const variants = Object.fromEntries(events.filter((id) => specs[id].variants).map((id) => [id, specs[id].variants]));
  const fields = Object.fromEntries(events.map((id) => [id, specs[id].fields]));
  const labels = Object.fromEntries(events.map((id) => [id, specs[id].label || "alertDesign.events." + id]));
  const metrics = Object.fromEntries(events.filter((id) => specs[id].metric).map((id) => [id, specs[id].metric]));
  const numeric = ["count", "viewers", "months", "bits", "points", "current", "target", "progress", "total", "delta", "level", "remaining", "milestone", "page", "pages", "people"];
  const text = ["message", "amount", "title", "unit", "phase", "winner", "key"];
  const variables = [...numeric, ...text];
  function variableKey(id, context) {
    const event = typeof context === "string" ? context : context?.eventMap?.[id] ? context.visualEvent : context?.event;
    if (id === "months" && event === "membership") return "alertDesign.live.membershipMonths";
    if (id === "amount" && event !== "donation") return "alertDesign.live.amount";
    if (id === "count" && event !== "gift") return "alertDesign.live.count";
    return ["count", "viewers", "months", "amount", "message", "name", "event"].includes(id) ? id : "alertDesign.live." + id;
  }
  const number = (value, max = 1e12, min = 0) => Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : 0;
  const clean = (value, max = 100) => typeof value === "string" ? value.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, " ").trim().slice(0, max) : "";
  const counterFields = [...numeric, "amount"];
  const counters = new RegExp("\\{(" + counterFields.join("|") + ")\\}");
  const counterParts = new RegExp("(\\{(?:name|" + counterFields.join("|") + ")\\})", "g");
  function counter(value) {
    if (typeof value !== "string" && typeof value !== "number") return null;
    const text2 = String(value);
    const match = /^([^\d]*)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,6}))?([^\d.,]*)$/u.exec(text2);
    if (!match) return null;
    const [, prefix, integer, fraction = "", suffix] = match;
    const scale = 10 ** fraction.length;
    const end = Number(integer.replaceAll(",", "") + fraction);
    if (!Number.isSafeInteger(end) || end < 1) return null;
    const start = fraction ? 0 : 1;
    const grouped = integer.includes(",");
    return {
      text: text2,
      total: end / scale,
      crossing(value2) {
        return end === start ? 0 : Math.max(0, (Math.ceil(value2 * scale - 1e-8) - start) / (end - start));
      },
      at(progress) {
        if (progress >= 1) return text2;
        const step = start + Math.floor((end - start) * Math.max(0, progress));
        const digits = String(Math.floor(step / scale));
        const whole = grouped ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : digits;
        const part = fraction ? "." + String(step % scale).padStart(fraction.length, "0") : "";
        return prefix + whole + part + suffix;
      }
    };
  }
  const gateFields = ["name", "event", "source", ...variables];
  const operators = (field) => numeric.includes(field) ? ["gte", "lte", "gt", "lt", "eq", "ne", "range"] : ["eq", "ne", "contains", "filled", "empty"];
  function gate(raw) {
    const err = () => {
      throw new TypeError("INVALID_DESIGN");
    };
    if (!Array.isArray(raw?.rules) || raw.rules.length < 1 || raw.rules.length > 12) err();
    return { mode: raw.mode === "any" ? "any" : "all", rules: raw.rules.map((rule) => {
      if (!gateFields.includes(rule?.field) || !operators(rule.field).includes(rule.op)) err();
      const { field, op } = rule;
      if (!numeric.includes(field)) return { field, op, value: clean(rule.value, 120) };
      const checked = (value) => {
        if (!Number.isFinite(value)) err();
        return number(value, 1e12, -1e12);
      };
      return { field, op, value: checked(rule.value), ...op === "range" ? { max: checked(rule.max) } : {} };
    }) };
  }
  function allowed(gate2, values) {
    if (!gate2 || !values) return true;
    return gate2.rules[gate2.mode === "any" ? "some" : "every"](({ field, op, value, max }) => {
      const have = values[field] ?? (numeric.includes(field) ? 0 : "");
      switch (op) {
        case "eq":
          return have === value;
        case "ne":
          return have !== value;
        case "gt":
          return have > value;
        case "gte":
          return have >= value;
        case "lt":
          return have < value;
        case "lte":
          return have <= value;
        case "range":
          return have >= value && have <= max;
        case "filled":
          return !!have;
        case "empty":
          return !have;
        case "contains":
          return String(have).toLowerCase().includes(value.toLowerCase());
        default:
          return false;
      }
    });
  }
  function rows(list, type, max) {
    if (!Array.isArray(list)) return [];
    return list.slice(0, max).map((row) => {
      const value = number(row?.value);
      if (type === "choices") return { title: clean(row?.title, 120), value, won: row?.won === true };
      const anonymous = row?.anonymous === true || !row?.name;
      const item = { name: anonymous ? "" : clean(row.name, 60), anonymous, value };
      if (type === "leaders" && row?.type) item.type = clean(row.type, 36);
      if (type === "entries") Object.assign(item, { at: number(row?.at, 1e14), type: clean(row?.type, 36) });
      return item;
    });
  }
  function live(raw = {}) {
    const v = raw && typeof raw === "object" ? raw : {};
    return {
      title: clean(v.title, 160),
      unit: clean(v.unit, 24),
      key: clean(v.key, 120),
      phase: clean(v.phase, 32),
      source: clean(v.source, 32),
      winner: clean(v.winner, 160),
      level: number(v.level),
      current: number(v.current),
      target: number(v.target),
      total: number(v.total),
      progress: number(v.progress, 100),
      delta: number(v.delta, 1e12, -1e12),
      remaining: number(v.remaining),
      page: number(v.page),
      pages: number(v.pages),
      people: number(v.people),
      milestone: number(v.milestone),
      bits: number(v.bits),
      points: number(v.points),
      entries: rows(v.entries, "entries", 100),
      leaders: rows(v.leaders, "leaders", 10),
      choices: rows(v.choices, "choices", 25),
      clockOrigin: number(v.clockOrigin, 1e14)
    };
  }
  const isVote = (event) => event === "poll" || event === "prediction";
  const totalOf = (choices) => number(choices.reduce((sum, row) => sum + number(row.value), 0));
  function sample(event) {
    const choices = [{ title: "Luna", value: 53 }, { title: "Mika", value: 34 }, { title: "Aki", value: 13 }];
    const voting = isVote(event);
    const votes = totalOf(choices);
    return {
      name: "Mika",
      months: 6,
      count: 5,
      viewers: 23,
      amount: "NT$ 500",
      message: "",
      title: "Studio",
      unit: "",
      current: voting ? votes : 650,
      target: voting ? 0 : 1e3,
      progress: 65,
      total: voting ? votes : 12,
      remaining: 90,
      level: 3,
      delta: 50,
      milestone: 500,
      page: 1,
      pages: 3,
      people: 32,
      phase: "progress",
      key: "",
      bits: 250,
      points: 500,
      winner: "Luna",
      source: "sample",
      entries: Array.from({ length: 12 }, (_, i) => ({ name: ["Mika", "Luna", "Rin", "Aki", "Nova", "Sora", "Eve", "Iris", "Noah", "Suki", "Yuri", "Kiko"][i], value: [25, 50, 100, 150, 75][i % 5], type: "custom" })),
      leaders: [{ name: "Luna", value: 300 }, { name: "Mika", value: 200 }, { name: "Aki", value: 150 }],
      choices
    };
  }
  function message(event, values) {
    const has = (field) => fields[event]?.includes(field);
    return {
      name: values.name,
      eventType: event,
      n: event === "raid" ? values.viewers : has("count") ? values.count : 0,
      months: has("months") ? values.months : 0,
      message: has("message") ? values.message : "",
      amountText: has("amount") ? values.amount : "",
      ...!native.includes(event) ? { live: live(values) } : {}
    };
  }
  return {
    events,
    native,
    inputs,
    activities,
    fields,
    variants,
    labels,
    metrics,
    numeric,
    variables,
    text,
    variableKey,
    live,
    rows,
    clean,
    number,
    sample,
    isVote,
    totalOf,
    message,
    counterFields,
    counter,
    counters,
    counterParts,
    gate,
    gateFields,
    operators,
    allowed
  };
});
