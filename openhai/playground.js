import { settings, prepare, ParameterError } from './sampling.js';
import { complete, SiteDataError } from './completion.js';

const $ = selector => document.querySelector(selector);
const root = document.documentElement;
$('#theme').onclick = () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('theme', root.dataset.theme);
};

function revealCard() {
  if (location.hash === '#agents') {
    $('[aria-controls="sdk"]').click();
    $('#agents').open = true;
    $('#agents').scrollIntoView();
  }
  if (location.hash === '#system-card') $('#system-card').open = true;
}


const preset = $('#preset');
const promptBox = $('#prompt');
const response = $('#response');
const source = $('#source');
const copyResponse = $('[data-copy="response"]');
const signal = $('#signal');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const figure = $('figure');
let visible = false;
let idleTimer;

const modes = document.querySelectorAll('.modes button');
for (const mode of modes) {
  mode.onclick = () => {
    for (const button of modes) button.setAttribute('aria-pressed', button === mode);
    $('#run').title = mode.title;
  };
}

for (const tab of document.querySelectorAll('.tabs button')) {
  tab.onclick = () => {
    for (const button of tab.parentElement.children) {
      button.setAttribute('aria-pressed', button === tab);
      document.getElementById(button.getAttribute('aria-controls')).hidden = button !== tab;
    }
  };
}
window.addEventListener('hashchange', revealCard);
revealCard();
document.querySelectorAll('a[href="#api"]').forEach(link => {
  link.onclick = () => $('[aria-controls="playground"]').click();
});

function renderJSON(element, value) {
  const tokens = JSON.stringify(value, null, 2).split(/("(?:[^"\\]|\\.)*"(?=:))/g);
  element.replaceChildren(...tokens.map((token, i) => {
    if (i % 2 === 0) return token;
    const key = document.createElement('b');
    key.textContent = token;
    return key;
  }));
}

const controls = $('#controls');
const context = $('#context');
let lastPrompt;
let lastReply;
let lastSeed;

for (const [name, spec] of Object.entries(settings)) {
  const label = document.createElement('label');
  label.textContent = spec.label;
  const input = document.createElement(spec.options ? 'select' : 'input');
  input.name = name;
  if (spec.options) {
    for (const value of spec.options) input.add(new Option(value, value));
  } else if (spec.limit) {
    input.maxLength = spec.limit;
    input.placeholder = 'None';
  } else {
    input.type = 'number';
    input.min = spec.min;
    input.max = spec.max;
    input.step = spec.step === 1 ? 1 : 'any';
    input.required = spec.value !== null;
    if (!input.required) input.placeholder = 'Random';
  }
  input.value = spec.value ?? '';
  label.append(input);
  $('#options').append(label);
}

function requestBody() {
  const body = { model: 'hai-0.1', prompt: promptBox.value, stream: false };
  if (context.value) body.context = context.value;
  for (const [name, spec] of Object.entries(settings)) {
    const input = controls.elements[name];
    const value = input.type === 'number' ? (input.value ? input.valueAsNumber : null) : input.value;
    if (value !== spec.value) body[name] = value;
  }
  return body;
}

function updateRequest() {
  const body = requestBody();
  renderJSON($('#request'), body);
  $('#summary').textContent = [controls.elements.reasoning_effort.value + ' effort',
    'T ' + controls.elements.temperature.value, body.seed === undefined ? 'random seed' : 'seed ' + body.seed].join(' · ');
  try {
    const { input, dropped, params } = prepare(body, false);
    $('#budget').textContent = `${input} / ${params.context_window} input tokens · ${dropped} removed`;
    $('#run').disabled = !$('form').checkValidity();
  } catch (error) {
    if (!(error instanceof ParameterError)) throw error;
    $('#budget').textContent = error.message;
    $('#run').disabled = true;
  }
  response.textContent = $('#run').disabled ? $('#budget').textContent : 'Run a prompt to see the response.';
  $('#stats').hidden = source.hidden = copyResponse.disabled = true;
}

controls.oninput = updateRequest;
$('#reset').onclick = () => {
  context.value = '';
  lastReply = undefined;
  for (const [name, spec] of Object.entries(settings)) {
    const input = controls.elements[name];
    input.value = spec.value ?? '';
  }
  updateRequest();
};
$('#previous').onclick = () => {
  context.value = lastPrompt;
  updateRequest();
};
$('#reuse').onclick = () => {
  controls.elements.seed.value = lastSeed;
  updateRequest();
  $('#run').focus();
};

preset.onchange = () => {
  promptBox.value = preset.value;
  if (!preset.value) promptBox.focus();
  updateRequest();
};
preset.onchange();
promptBox.oninput = () => {
  preset.value = Array.from(preset.options).find(o => o.value === promptBox.value)?.value || '';
  updateRequest();
};

// SVG stage numbers follow the signal from the input branches to the axon terminals.
function propagate(container) {
  const times = [0, 330, 630, 900, 1230, 1750, 2100];
  const animations = [];
  for (const edge of container.querySelectorAll('[data-step]')) {
    const stage = Number(edge.dataset.step);
    const trace = edge.cloneNode();
    trace.removeAttribute('data-step');
    trace.removeAttribute('fill');
    trace.setAttribute('marker-end', 'none');
    trace.setAttribute('pathLength', '1');
    trace.setAttribute('class', 'trace');
    edge.after(trace);
    const animation = trace.animate([
      { strokeDashoffset: 0.3, opacity: 1 }, { strokeDashoffset: -1, opacity: 1 }
    ], { delay: times[stage], duration: times[stage + 1] - times[stage] });
    animation.onfinish = animation.oncancel = () => trace.remove();
    animations.push(animation);
  }
  for (const node of container.querySelectorAll('[data-pulse]')) {
    const stage = Number(node.dataset.pulse);
    animations.push(node.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.7)' },
      { transform: 'scale(1)' }], { delay: times[stage], duration: 460 }));
  }
  return Promise.all(animations.map(a => a.finished.catch(e => {
    if (e.name !== 'AbortError') throw e;
  })));
}

function stopDiagram() {
  clearTimeout(idleTimer);
  figure.getAnimations({ subtree: true }).forEach(a => a.cancel());
}

function playDiagram(force = false) {
  stopDiagram();
  if (reduced.matches || (!visible && !force)) return;
  propagate(figure);
  if (visible) idleTimer = setTimeout(playDiagram, 6000);
}

new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  playDiagram();
}).observe(figure);

reduced.onchange = () => {
  playDiagram();
  signal.getAnimations({ subtree: true }).forEach(a => a.cancel());
};

promptBox.onkeydown = event => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !$('#run').disabled) {
    event.preventDefault();
    $('form').requestSubmit();
  }
};

$('form').onsubmit = async event => {
  event.preventDefault();
  const body = requestBody();
  const ultra = $('#ultra').getAttribute('aria-pressed') === 'true';
  for (const mode of modes) mode.disabled = true;
  $('#stats').hidden = true;
  controls.disabled = preset.disabled = promptBox.disabled = $('#run').disabled = copyResponse.disabled = true;
  $('#run').textContent = 'Running';
  source.hidden = true;
  response.textContent = 'Processing…';
  signal.hidden = reduced.matches;
  playDiagram(true);
  try {
    const animation = reduced.matches ? null : propagate(signal);
    if (ultra) {
      await animation;
      const to = $('#ultra').dataset.email;
      const subject = 'OpenHAI Conversation';
      const message = body.prompt.replace(/\n/g, '\r\n');
      renderJSON(response, { to, subject, body: body.prompt });
      response.scrollTop = 0;
      copyResponse.disabled = false;
      source.href = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
      source.textContent = 'Open email draft ↗';
      source.hidden = false;
      source.click();
      return;
    }
    const [result] = await Promise.all([
      complete(body, location.origin, false, $('#playground').dataset.origin, lastReply),
      animation
    ]);
    const { mock, ...completion } = result;
    renderJSON(response, completion);
    response.scrollTop = 0;
    lastPrompt = body.prompt;
    lastReply = result.choices[0].text;
    lastSeed = result.sampling.seed;
    $('#previous').disabled = $('#stats').hidden = false;
    $('#stats output').textContent = `Seed ${lastSeed} · ${result.usage.prompt_tokens} in / ${result.usage.completion_tokens} out · ${result.sampling.fingerprint}`;
    source.href = result.source;
    source.textContent = source.protocol === 'mailto:' ? 'Send email ↗' : 'Open source ↗';
    source.hidden = false;
    copyResponse.disabled = false;
  } catch (error) {
    response.textContent = 'Site data unavailable. Please try again.';
    if (!(error instanceof SiteDataError)) throw error;
    console.error(error);
  } finally {
    signal.getAnimations({ subtree: true }).forEach(a => a.cancel());
    signal.hidden = true;
    $('#run').textContent = 'Run →';
    for (const mode of modes) mode.disabled = false;
    controls.disabled = preset.disabled = promptBox.disabled = $('#run').disabled = false;
  }
};

$('#generate-key').onclick = $('#renew-key').onclick = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const key = 'hai_' + btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_');
  $('#generate-key').hidden = true;
  $('#key-result').hidden = false;
  $('#sdk-key').textContent = key;
  document.querySelectorAll('.key-value').forEach(slot => slot.textContent = key);
  const copy = $('[data-copy="sdk-key"]');
  copy.textContent = 'Copy';
  copy.focus({ preventScroll: true });
};

document.querySelectorAll('[data-copy]').forEach(button => {
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText($('#' + button.dataset.copy).textContent);
      button.textContent = 'Copied';
    } catch (error) {
      button.textContent = 'Copy failed';
      console.error(error);
    }
    setTimeout(() => button.textContent = 'Copy', 1800);
  };
});
