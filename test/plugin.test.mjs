import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const plain = (value) => JSON.parse(JSON.stringify(value))
const settle = () => new Promise((resolve) => setImmediate(resolve))
const clientPath = path.join(here, '..', 'client.js')

/** In-memory localStorage stand-in. */
function createStorage() {
  const map = new Map()
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)) },
    removeItem: (key) => { map.delete(key) },
  }
}

/** Minimal React stand-in good enough to render this plugin's component. */
function createReact() {
  const Fragment = Symbol('Fragment')
  const stateSlots = []
  let stateCursor = 0
  let lastSubscribe
  const effects = []
  const React = {
    Fragment,
    createElement(type, props, ...children) {
      return { type, props: { ...(props || {}), children } }
    },
    useMemo(factory) { return factory() },
    useCallback(fn) { return fn },
    useState(initial) {
      const index = stateCursor++
      if (!(index in stateSlots)) stateSlots[index] = initial
      const set = (value) => { stateSlots[index] = typeof value === 'function' ? value(stateSlots[index]) : value }
      return [stateSlots[index], set]
    },
    useEffect(fn) { effects.push(fn) },
    useSyncExternalStore(subscribe, getSnapshot) {
      lastSubscribe = subscribe
      subscribe(() => {})
      return getSnapshot()
    },
  }
  return {
    React,
    render(component, props) {
      stateCursor = 0
      effects.length = 0
      const tree = component(props)
      for (const effect of effects) effect()
      return tree
    },
    get subscribe() { return lastSubscribe },
  }
}

/** Load client.js in a sandbox and return the module plus its harness. */
function loadPlugin(storage) {
  const code = fs.readFileSync(clientPath, 'utf8')
  let definition
  const sandbox = {
    console,
    localStorage: storage,
    window: { __ModuleLoader__: { load(def) { definition = def } } },
  }
  vm.createContext(sandbox)
  vm.runInContext(code, sandbox)
  assert.ok(definition, 'client.js must call window.__ModuleLoader__.load')
  const react = createReact()
  const mod = definition.factory((name) => {
    if (name === 'react') return react.React
    throw new Error('unexpected require: ' + name)
  })
  return { definition, mod, react }
}

/** Fake per-session model directory store. */
function createDirectory(initial) {
  let state = { status: 'ready', groups: [], failures: [], pending: null, error: null, routable: true, ...initial }
  const listeners = new Set()
  const calls = []
  return {
    calls,
    store: {
      getSnapshot: () => state,
      subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb) },
    },
    set(patch) {
      state = { ...state, ...patch }
      for (const cb of [...listeners]) cb()
    },
    load: () => Promise.resolve(state),
    select(selection) {
      calls.push(selection)
      // Emulate the projection update that follows a successful selection.
      state = { ...state, status: 'ready', pending: null, error: null, current: { ...selection } }
      for (const cb of [...listeners]) cb()
      return Promise.resolve({ ok: true, value: undefined })
    },
  }
}

const GROUPS = [
  {
    id: 'prov',
    name: 'Provider',
    models: [
      { id: 'alpha', name: 'Alpha', reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }] } },
      { id: 'beta', name: 'Beta', reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'max', name: 'Max' }] } },
    ],
  },
]

function findButton(tree) {
  if (!tree || typeof tree !== 'object') return undefined
  if (tree.type === 'button') return tree
  const children = tree.props && tree.props.children
  if (!Array.isArray(children)) return undefined
  for (const child of children) {
    const hit = findButton(child)
    if (hit) return hit
  }
  return undefined
}

function textOf(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (!node || typeof node !== 'object') return ''
  const children = node.props && node.props.children
  return Array.isArray(children) ? children.map(textOf).join('') : ''
}

test('tracker toggles between the two most recent models and keeps efforts', () => {
  const storage = createStorage()
  const { mod } = loadPlugin(storage)
  const { createTracker } = mod._internals
  const tracker = createTracker('s1', storage)

  tracker.observe({ current: { provider: 'p', model: 'a', reasoningEffort: 'high' } })
  assert.equal(tracker.target(), undefined, 'first model has no previous')

  // Only the reasoning effort changes: previous model history must not move.
  tracker.observe({ current: { provider: 'p', model: 'a', reasoningEffort: 'max' } })
  assert.equal(tracker.target(), undefined)

  tracker.observe({ current: { provider: 'p', model: 'b', reasoningEffort: 'low' } })
  assert.deepEqual(plain(tracker.target()), { provider: 'p', model: 'a', reasoningEffort: 'max' })
  assert.equal(tracker.effortFor({ provider: 'p', model: 'a' }), 'max')
  assert.equal(tracker.effortFor({ provider: 'p', model: 'b' }), 'low')

  tracker.observe({ current: { provider: 'p', model: 'a', reasoningEffort: 'high' } })
  assert.deepEqual(plain(tracker.target()), { provider: 'p', model: 'b', reasoningEffort: 'low' })
  assert.equal(tracker.effortFor({ provider: 'p', model: 'a' }), 'high')

  // Persistence: a fresh tracker sees the previous model but keeps it only
  // while it differs from the current one.
  const reloaded = createTracker('s1', storage)
  reloaded.observe({ current: { provider: 'p', model: 'a', reasoningEffort: 'high' } })
  assert.deepEqual(plain(reloaded.target()), { provider: 'p', model: 'b', reasoningEffort: 'low' })
  const stale = createTracker('s1', storage)
  stale.observe({ current: { provider: 'p', model: 'b', reasoningEffort: 'low' } })
  assert.equal(stale.target(), undefined, 'persisted previous equal to current is stale')
})

test('module registers the composer-left button and toggles with a click', async () => {
  const storage = createStorage()
  const { mod, react } = loadPlugin(storage)
  assert.deepEqual(plain(mod.inject), ['slots', 'locale'])

  let registration
  let dictionary
  const dir = createDirectory({ current: { provider: 'prov', model: 'alpha', reasoningEffort: 'high' }, groups: GROUPS })
  const ctx = {
    effect(fn) { fn() },
    locale: { register(ns, dict) { dictionary = { ns, dict } } },
    inject(names, fn) {
      assert.deepEqual(plain(names), ['slots', 'modelDirectories'])
      fn({
        modelDirectories: { directoryFor: (sid) => { assert.equal(sid, 's1'); return dir } },
        slots: {
          inject(name, fn2) { assert.equal(name, 'conversation.input.left'); fn2() },
          register(options, component) { registration = { options, component }; return () => {} },
        },
      })
    },
  }
  mod.apply(ctx)
  assert.equal(dictionary.ns, 'lastModelSwitch')
  assert.equal(registration.options.name, 'conversation.input.left')
  assert.equal(registration.options.id, 'dsh-last-model-switch')
  assert.equal(registration.options.order, 7)
  assert.equal(registration.options.locale, 'lastModelSwitch')
  const injected = registration.options.inject('s1')
  assert.equal(injected.targetSessionId, 's1')
  assert.equal(injected.getDirectory('s1'), dir)

  const Component = registration.component
  const props = { targetSessionId: 's1', getDirectory: injected.getDirectory }
  const render = () => react.render(Component, props)

  // First render: only Alpha has been seen, so there is no previous model yet.
  assert.equal(render(), null)

  // Switch to Beta in the model menu: the button appears and names Alpha.
  dir.set({ current: { provider: 'prov', model: 'beta', reasoningEffort: 'max' } })
  let tree = render()
  let button = findButton(tree)
  assert.ok(button, 'button appears once a previous model exists')
  assert.equal(textOf(button), 'Alpha')
  assert.equal(button.props.disabled, false)

  // Click: switches back to Alpha and restores Alpha's last reasoning effort.
  button.props.onClick()
  await settle()
  assert.equal(dir.calls.length, 1)
  assert.deepEqual(plain(dir.calls[0]), { provider: 'prov', model: 'alpha', reasoningEffort: 'high' })

  // After the switch the button now points back to Beta with its effort.
  tree = render()
  button = findButton(tree)
  assert.equal(textOf(button), 'Beta')
  button.props.onClick()
  await settle()
  assert.equal(dir.calls.length, 2)
  assert.deepEqual(plain(dir.calls[1]), { provider: 'prov', model: 'beta', reasoningEffort: 'max' })

  // Effort-only change on the same model does not replace the previous model.
  dir.set({ current: { provider: 'prov', model: 'alpha', reasoningEffort: 'low' } })
  tree = render()
  button = findButton(tree)
  assert.equal(textOf(button), 'Beta')
})

test('button hides for subagents and disables an unavailable previous model', async () => {
  const storage = createStorage()
  const { mod, react } = loadPlugin(storage)
  const dir = createDirectory({ current: { provider: 'prov', model: 'alpha' }, groups: GROUPS })
  const Component = mod._internals.LastModelSwitch
  const baseProps = { targetSessionId: 's2', getDirectory: () => dir }

  react.render(Component, baseProps)
  dir.set({ current: { provider: 'prov', model: 'beta' } })
  let tree = react.render(Component, baseProps)
  assert.ok(findButton(tree))

  // Addressed subagent sessions do not get the button.
  const subagentTree = react.render(Component, { ...baseProps, useSession: (select) => select({ subagent: true }) })
  assert.equal(subagentTree, null)

  // Previous model removed from the catalog: visible but disabled, click is a no-op.
  dir.set({ groups: [{ id: 'prov', name: 'Provider', models: [GROUPS[0].models[1]] }] })
  tree = react.render(Component, baseProps)
  const button = findButton(tree)
  assert.ok(button)
  assert.equal(button.props.disabled, true)
  assert.match(button.props.title, /不可用/)
  button.props.onClick()
  await settle()
  assert.equal(dir.calls.length, 0)
})

test('a failed selection surfaces its message without moving history', async () => {
  const storage = createStorage()
  const { mod, react } = loadPlugin(storage)
  const dir = createDirectory({ current: { provider: 'prov', model: 'alpha', reasoningEffort: 'high' }, groups: GROUPS })
  const Component = mod._internals.LastModelSwitch
  const props = { targetSessionId: 's3', getDirectory: () => dir }
  react.render(Component, props)
  dir.set({ current: { provider: 'prov', model: 'beta', reasoningEffort: 'max' } })
  let tree = react.render(Component, props)
  let button = findButton(tree)
  assert.equal(textOf(button), 'Alpha')

  dir.select = () => Promise.resolve({ ok: false, error: { code: 'x', message: 'boom' } })
  button.props.onClick()
  await settle()
  tree = react.render(Component, props)
  button = findButton(tree)
  assert.match(button.props.title, /boom/)
  assert.equal(textOf(button), 'Alpha')
})
