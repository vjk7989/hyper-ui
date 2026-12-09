export type Target = string | { text: string };

const PRELUDE = `
const INTERACTIVE = 'button,a[href],input,textarea,select,[role=button],[role=link],[role=menuitem],[role=tab],[role=switch],[role=checkbox],[role=option],[data-testid][onclick],[data-testid][tabindex]';
const hidden = (el) => {
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return true;
  const s = getComputedStyle(el);
  if (s.display === 'none' || s.visibility === 'hidden') return true;
  return !!el.closest('[aria-hidden="true"]');
};
const clip = (s) => (s || '').replace(/\\s+/g, ' ').trim().slice(0, 120);
const nameOf = (el) => {
  const label = el.getAttribute('aria-label');
  if (label && label.trim()) return clip(label);
  const by = el.getAttribute('aria-labelledby');
  if (by) {
    const t = by.split(/\\s+/).map((id) => { const n = document.getElementById(id); return n ? n.innerText || n.textContent : ''; }).join(' ');
    if (clip(t)) return clip(t);
  }
  if (el.labels && el.labels.length) {
    const t = clip(Array.from(el.labels).map((l) => l.innerText || l.textContent).join(' '));
    if (t) return t;
  }
  return clip(el.innerText || el.textContent);
};
const roleOf = (el) => {
  const explicit = el.getAttribute('role');
  if (explicit) return explicit;
  const tag = el.tagName.toLowerCase();
  if (tag === 'a') return 'link';
  if (tag === 'button') return 'button';
  if (tag === 'select') return 'combobox';
  if (tag === 'textarea') return 'textbox';
  if (tag === 'input') {
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    return type === 'checkbox' || type === 'radio' ? type : type === 'button' || type === 'submit' ? 'button' : 'textbox';
  }
  return 'generic';
};
const centre = (el) => {
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
};
const find = (target) => {
  if (typeof target === 'string') {
    const sel = /^[ct]\\d+$/.test(target) ? '[data-hyperui-ref="' + target + '"]' : target;
    return document.querySelector(sel);
  }
  const want = target.text.trim().toLowerCase();
  if (!want) return null;
  const all = Array.from(document.body.querySelectorAll('*')).filter((el) => !hidden(el));
  const pick = (test) => {
    const hits = all.filter((el) => test(nameOf(el).toLowerCase()));
    return hits.find((el) => !hits.some((o) => o !== el && el.contains(o))) || null;
  };
  return pick((n) => n === want) || pick((n) => n.includes(want));
};
const lookup = (target) => {
  try {
    const el = find(target);
    return el ? { el } : { error: 'no element matches ' + JSON.stringify(target) };
  } catch (e) {
    return { error: 'invalid selector ' + JSON.stringify(target) };
  }
};
`;

export function snapshotScript(prefix: 'c' | 't'): string {
  return `(() => {${PRELUDE}
  document.querySelectorAll('[data-hyperui-ref^="${prefix}"]').forEach((el) => el.removeAttribute('data-hyperui-ref'));
  const picked = [];
  const taken = (el) => picked.some((p) => p === el || p.contains(el));
  document.querySelectorAll(INTERACTIVE).forEach((el) => {
    if (!hidden(el) && !taken(el)) picked.push(el);
  });
  document.querySelectorAll('body *').forEach((el) => {
    if (taken(el) || el.matches(INTERACTIVE) || hidden(el)) return;
    if (getComputedStyle(el).cursor !== 'pointer') return;
    if (el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer' && !hidden(el.parentElement)) return;
    picked.push(el);
  });
  const elements = picked.map((el, i) => {
    const ref = '${prefix}' + (i + 1);
    el.setAttribute('data-hyperui-ref', ref);
    const r = el.getBoundingClientRect();
    const out = {
      ref,
      role: roleOf(el),
      name: nameOf(el),
      testId: el.getAttribute('data-testid') || undefined,
      text: clip(el.innerText || el.textContent),
      enabled: !(el.disabled || el.getAttribute('aria-disabled') === 'true'),
      rect: { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) },
    };
    const role = out.role;
    if (role === 'checkbox' || role === 'radio' || role === 'switch') {
      out.checked = el.checked !== undefined && el.tagName !== 'DIV' && el.tagName !== 'BUTTON' ? !!el.checked : el.getAttribute('aria-checked') === 'true';
    }
    return out;
  });
  return { title: document.title, url: location.href, elements };
})()`;
}

export function resolveScript(target: Target): string {
  return `(() => {${PRELUDE}
  const found = lookup(${JSON.stringify(target)});
  return found.error ? { error: found.error } : centre(found.el);
})()`;
}

export function textScript(target?: Target): string {
  return `(() => {${PRELUDE}
  const target = ${JSON.stringify(target ?? null)};
  if (target === null) return { text: document.body.innerText };
  const found = lookup(target);
  return found.error ? { error: found.error } : { text: found.el.innerText };
})()`;
}
