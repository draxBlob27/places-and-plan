import { matches, norm, parseTrip } from './guide.js';
import { icon as i } from './icons.js';
export const esc = (value = '') =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

function field(origin) {
  const id = origin ? 'from' : 'to';
  return `<div class="field">
    <label for="${id}"><span class="${origin ? 'origin' : 'dest'}">${i(origin ? 'CircleDot' : 'MapPin', 25)}</span>
      <span class="entry"><b>${origin ? 'From' : 'To'}</b>
      <input autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false" type="text" id="${id}" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-list" aria-describedby="route-error" enterkeyhint="${origin ? 'next' : 'go'}" placeholder="${origin ? 'Enter starting city' : 'Enter destination'}"></span>
    </label>
    <button type="button" aria-label="Clear ${origin ? 'origin' : 'destination'}" class="clear center" hidden>${i('X', 17)}</button>
    <div role="listbox" aria-label="${origin ? 'Starting cities' : 'Destinations'}" id="${id}-list" class="dropdown"></div>
  </div>`;
}

export function planner() {
  return `<form autocomplete="off" class="planner" aria-label="Plan a road trip" novalidate>
    ${field(true)}
    <div class="swap"><button type="button" class="circle" aria-label="Swap cities">${i('ArrowLeftRight', 19)}${i('ArrowUpDown', 19)}</button></div>
    ${field(false)}
    <button class="btn orange submit" type="submit">Plan my trip ${i('ArrowRight', 22)}</button>
    <p class="error" id="route-error" role="alert"></p>
  </form>`;
}

export function connectForm(form, places, plan, from, to) {
  const popular = [
    'Delhi',
    'Bengaluru',
    'Mumbai',
    'Hyderabad',
    'Chennai',
    'Pune',
    'Kolkata',
    'Ahmedabad',
  ];
  const suggested = ['Jaipur', 'Goa', 'Mysuru', 'Pune', 'Puducherry', 'Agra', 'Amritsar', 'Kochi'];
  const fields = [...form.querySelectorAll('.field')].map((box, n) => ({
    box,
    n,
    input: box.querySelector('input'),
    clear: box.querySelector('.clear'),
    list: box.querySelector('.dropdown'),
    chosen: null,
    options: [],
    index: -1,
  }));
  const error = form.querySelector('.error');
  function close(f) {
    f.box.classList.remove('open');
    f.input.setAttribute('aria-expanded', 'false');
    f.input.removeAttribute('aria-activedescendant');
    f.index = -1;
    f.list.replaceChildren();
  }
  function select(f, city) {
    f.chosen = city;
    f.input.value = city?.name || '';
    f.clear.hidden = !city;
    f.box.classList.remove('invalid');
    f.input.removeAttribute('aria-invalid');
    close(f);
  }
  function choose(f, k) {
    const city = f.options[k];
    if (!city) return;
    select(f, city);
    error.textContent = '';
    f.input.blur();
    if (!fields[1 - f.n].input.value) fields[1 - f.n].input.focus();
  }
  function move(f, k) {
    if (!f.options.length) return;
    f.index = (k + f.options.length) % f.options.length;
    const active = f.list.querySelector('[aria-selected=true]');
    active?.setAttribute('aria-selected', 'false');
    const item = f.list.querySelector('[data-n="' + f.index + '"]');
    if (!item) return;
    item.setAttribute('aria-selected', 'true');
    f.input.setAttribute('aria-activedescendant', item.id);
    if (
      item.offsetTop < f.list.scrollTop ||
      item.offsetTop + item.offsetHeight > f.list.clientHeight + f.list.scrollTop
    )
      f.list.scrollTop = item.offsetTop - 18;
  }
  function show(f) {
    close(fields[1 - f.n]);
    const input = f.input,
      term = input.value.trim();
    let list = term
      ? matches(places, term)
      : (f.n ? suggested : popular).map((name) => places.find((t) => t.name === name));
    if (!term) list = list.filter((p) => p !== fields[1 - f.n].chosen);
    f.options = list;
    f.box.classList.add('open');
    input.setAttribute('aria-expanded', 'true');
    input.removeAttribute('aria-activedescendant');
    f.index = -1;
    f.list.innerHTML =
      (term
        ? ''
        : '<span class="caption">' +
          (f.n ? 'Popular destinations' : 'Popular starting points') +
          '</span>') +
      (list
        .map(
          (
            p,
            k,
          ) => `<div role="option" class="option" id="${input.id}-option-${k}" data-n="${k}" aria-selected="false">
        ${i('MapPin', 17)}<div><span>${esc(p.name)}</span><small>${esc(p.name === p.state ? 'India' : p.state)}</small></div>
        ${p.full ? '<span class="badge">' + i('BookOpen', 13) + ' Guide</span>' : ''}</div>`,
        )
        .join('') ||
        '<p class="menu-empty">No matching city. Try another spelling or a nearby town in India.</p>');
    f.list.scrollTop = 0;
    if (
      matchMedia('(max-width:760px)').matches &&
      input.getBoundingClientRect().top > window.innerHeight * 0.53
    )
      f.box.scrollIntoView({ block: 'start' });
  }
  function resolve(f) {
    if (f.chosen) return f.chosen;
    const q = norm(f.input.value);
    if (!q) return null;
    return matches(places, q).find((p) => p.terms.includes(q));
  }
  function invalidate(f, text) {
    error.textContent = text;
    f.input.focus();
    close(f);
    f.box.classList.add('invalid');
    f.input.setAttribute('aria-invalid', 'true');
  }
  for (const f of fields) {
    const input = f.input;
    f.list.addEventListener('mousedown', (event) => event.preventDefault());
    f.list.addEventListener('click', (event) => {
      const hit = event.target.closest('[data-n]');
      if (hit) choose(f, Number(hit.dataset.n));
    });
    input.addEventListener('focus', () => {
      show(f);
      if (f.chosen) input.select();
    });
    input.addEventListener('click', () => {
      if (!f.box.classList.contains('open')) show(f);
    });
    input.addEventListener('input', () => {
      error.textContent = '';
      f.chosen = null;
      f.clear.hidden = !input.value;
      f.box.classList.remove('invalid');
      input.removeAttribute('aria-invalid');
      const pair = parseTrip(input.value);
      if (pair) {
        fields.forEach((g, n) => {
          select(g, null);
          g.input.value = pair[n].trim();
          g.chosen = resolve(g);
          if (g.chosen) select(g, g.chosen);
          g.clear.hidden = false;
        });
        if (!fields[1].chosen) {
          fields[1].input.focus();
          show(fields[1]);
        } else input.blur();
        return;
      }
      show(f);
    });
    input.addEventListener('blur', () =>
      setTimeout(() => {
        if (document.activeElement !== input) close(f);
      }, 160),
    );
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && f.box.classList.contains('open')) {
        ev.preventDefault();
        close(f);
      }
      if (['ArrowUp', 'ArrowDown'].includes(ev.key)) {
        ev.preventDefault();
        if (!f.box.classList.contains('open')) show(f);
        move(
          f,
          f.index === -1 && ev.key === 'ArrowUp'
            ? f.options.length - 1
            : f.index + (ev.key === 'ArrowUp' ? -1 : 1),
        );
      }
      if (ev.key === 'Enter' && f.box.classList.contains('open')) {
        const hit = f.index !== -1 ? f.index : f.input.value ? 0 : -1;
        if (hit !== -1 && f.options[hit]) {
          ev.preventDefault();
          const submit = f.n && resolve(fields[0]) && f.index === -1 && resolve(f);
          choose(f, hit);
          if (submit) form.requestSubmit();
        }
      }
    });
    f.clear.addEventListener('click', () => {
      select(f, null);
      error.textContent = '';
      input.focus();
      show(f);
    });
  }
  select(fields[0], from);
  select(fields[1], to);
  form.querySelector('.swap button').onclick = () => {
    const old = fields.map((f) => [f.chosen, f.input.value]);
    fields.forEach((f, n) => {
      const [p, value] = old[1 - n];
      select(f, p);
      f.input.value = value;
      f.clear.hidden = !value;
    });
    error.textContent = '';
  };
  form.onsubmit = (ev) => {
    ev.preventDefault();
    const [a, b] = fields.map(resolve);
    if (!a || !b) {
      const f = fields[a ? 1 : 0];
      return invalidate(
        f,
        f.input.value
          ? 'Choose a city from the suggestions or try a nearby town.'
          : 'Enter ' + (a ? 'a destination.' : 'a starting city.'),
      );
    }
    if (a === b || a.node === b.node)
      return invalidate(fields[1], 'Choose two different cities to plan a drive.');
    fields.forEach(close);
    plan(a, b);
  };
}
