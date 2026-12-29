/**
 * dsh-last-model-switch — browser half.
 *
 * One composer-toolbar button: click it to switch back to the previously used
 * model of the current session. It remembers the last model each session used
 * (persisted in localStorage) and toggles between the two most recent models,
 * restoring the reasoning effort each model was last used with.
 *
 * It reads the same per-session ModelDirectory as the built-in model menu and
 * submits through the same dir.select(...) (session.selectModel) call, so the
 * model menu stays in sync.
 */
window.__ModuleLoader__.load({
  id: 'dsh-last-model-switch',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'lastModelSwitch'
    const STORAGE_PREFIX = 'dsh-last-model-switch:v1:'
    const PREV_PREFIX = STORAGE_PREFIX + 'prev:'
    const EFFORT_KEY = STORAGE_PREFIX + 'effort'

    const DICT = {
      zh: {
        hint: '点一下切回上一个模型：{model}（再点一下切回来）',
        unavailable: '上一个模型 {model} 当前不可用',
        failed: '切换失败：{message}',
        aria: '上一个模型：{model}',
      },
      en: {
        hint: 'Click to switch back to the previous model: {model} (click again to switch back)',
        unavailable: 'Previous model {model} is currently unavailable',
        failed: 'Switch failed: {message}',
        aria: 'Previous model: {model}',
      },
    }

    // One chip matching the sibling composer controls (same 28px height and
    // 13/20 label as the model seat), with the theme's own tokens only.
    const CSS = [
      '.dsh-lms-btn{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 9px;',
      'border:none;border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);',
      'font-size:13px;line-height:20px;font-weight:400;white-space:nowrap;cursor:pointer;',
      'font-family:inherit;transition:background-color .12s ease,color .12s ease}',
      '.dsh-lms-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
      '.dsh-lms-btn:focus-visible{outline:none;box-shadow:0 0 0 2px var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary))}',
      '.dsh-lms-btn:disabled{opacity:.5;cursor:default}',
      '.dsh-lms-btn.dsh-lms-err{color:var(--dsw-alias-state-error-primary)}',
      '.dsh-lms-icon{width:14px;height:14px;flex:none;display:block}',
      '.dsh-lms-text{max-width:160px;overflow:hidden;text-overflow:ellipsis}',
    ].join('')

    /** Safe localStorage accessor (null when unavailable). */
    function getStorage() {
      try {
        const storage = globalThis.localStorage
        return storage && typeof storage.getItem === 'function' ? storage : null
      } catch (_error) { return null }
    }

    /** Read a JSON value from localStorage; null on any failure. */
    function readJson(storage, key) {
      if (!storage) return null
      try {
        const raw = storage.getItem(key)
        if (!raw) return null
        return JSON.parse(raw)
      } catch (_error) { return null }
    }

    /** Write a JSON value to localStorage (null/undefined removes the key). */
    function writeJson(storage, key, value) {
      if (!storage) return
      try {
        if (value === null || value === undefined) storage.removeItem(key)
        else storage.setItem(key, JSON.stringify(value))
      } catch (_error) { /* quota or privacy mode: keep memory only */ }
    }

    /** Keep only the fields of a model selection this plugin cares about. */
    function normalize(selection) {
      if (!selection || typeof selection !== 'object') return undefined
      const provider = typeof selection.provider === 'string' ? selection.provider : ''
      const model = typeof selection.model === 'string' ? selection.model : ''
      if (!provider || !model) return undefined
      const out = { provider, model }
      if (typeof selection.reasoningEffort === 'string' && selection.reasoningEffort !== '') out.reasoningEffort = selection.reasoningEffort
      return out
    }

    function sameModel(a, b) {
      return Boolean(a && b && a.provider === b.provider && a.model === b.model)
    }

    function modelKey(sel) { return sel.provider + '/' + sel.model }

    /** Read the per-model effort memory (provider/model -> explicit effort id). */
    function readEfforts(storage) {
      const raw = readJson(storage, EFFORT_KEY)
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
      const out = {}
      for (const key of Object.keys(raw)) {
        if (typeof raw[key] === 'string' && raw[key] !== '') out[key] = raw[key]
      }
      return out
    }

    /**
     * Per-session tracker: remembers the previous model and each model's last
     * explicit reasoning effort. Pure logic, no React.
     * @param sessionId - owning session id.
     * @param storageOverride - test seam; defaults to globalThis.localStorage.
     */
    function createTracker(sessionId, storageOverride) {
      const storage = storageOverride !== undefined ? storageOverride : getStorage()
      const prevKey = PREV_PREFIX + String(sessionId)
      let previous = normalize(readJson(storage, prevKey))
      let current
      const efforts = readEfforts(storage)

      const persistPrevious = () => writeJson(storage, prevKey, previous || null)
      const persistEfforts = () => writeJson(storage, EFFORT_KEY, Object.keys(efforts).length ? efforts : null)

      const rememberEffort = (sel) => {
        if (!sel) return
        const key = modelKey(sel)
        const had = Object.prototype.hasOwnProperty.call(efforts, key)
        if (typeof sel.reasoningEffort === 'string' && sel.reasoningEffort !== '') {
          if (efforts[key] !== sel.reasoningEffort) { efforts[key] = sel.reasoningEffort; persistEfforts() }
        } else if (had) {
          delete efforts[key]
          persistEfforts()
        }
      }

      return {
        /** Observe the directory snapshot after every store change. */
        observe(state) {
          const cur = normalize(state && state.current)
          if (!cur) return
          if (!current) {
            current = cur
            // A persisted previous that equals the current model is stale
            // (e.g. the page was reloaded after switching back).
            if (previous && sameModel(previous, cur)) { previous = undefined; persistPrevious() }
            rememberEffort(cur)
            return
          }
          if (sameModel(current, cur)) {
            current = cur
            rememberEffort(cur)
            return
          }
          rememberEffort(current)
          previous = current
          current = cur
          persistPrevious()
          rememberEffort(cur)
        },
        /** The model to switch back to, or undefined. */
        target() { return previous },
        /** Last explicit effort recorded for a model (undefined = default). */
        effortFor(sel) {
          if (!sel) return undefined
          const key = modelKey(sel)
          return Object.prototype.hasOwnProperty.call(efforts, key) ? efforts[key] : undefined
        },
      }
    }

    const trackers = new Map()
    function trackerFor(sessionId) {
      const id = String(sessionId)
      let tracker = trackers.get(id)
      if (!tracker) { tracker = createTracker(id); trackers.set(id, tracker) }
      return tracker
    }

    /** Find one provider's exact model entry in the loaded catalog groups. */
    function findModel(groups, provider, model) {
      if (!Array.isArray(groups)) return undefined
      for (const group of groups) {
        if (!group || group.id !== provider) continue
        const models = group.models || []
        for (const entry of models) if (entry && entry.id === model) return entry
      }
      return undefined
    }

    /** Whether the target's recorded effort is still declared by the loaded model. */
    function effortStillDeclared(entry, effort) {
      if (effort === undefined) return false
      const reasoning = entry && entry.reasoning
      const levels = reasoning && Array.isArray(reasoning.efforts) ? reasoning.efforts : []
      if (levels.length === 0) return false
      return levels.some(level => level && level.id === effort)
    }

    function LastModelSwitch(props) {
      const sessionId = props.targetSessionId !== undefined ? props.targetSessionId : props.sessionId
      const getDirectory = props.getDirectory
      const t = props.t

      // Addressed subagent sessions may not touch the model route.
      let isSubagent = false
      try {
        if (typeof props.useSession === 'function') {
          isSubagent = props.useSession(snapshot => Boolean(snapshot && snapshot.subagent))
        }
      } catch (_error) { isSubagent = false }

      const dir = React.useMemo(() => {
        try { return getDirectory(sessionId) } catch (_error) { return null }
      }, [sessionId, getDirectory])

      const tracker = React.useMemo(() => {
        if (sessionId === undefined || sessionId === null || sessionId === '') return null
        try { return trackerFor(sessionId) } catch (_error) { return null }
      }, [sessionId])

      const subscribe = React.useCallback((cb) => {
        if (!dir) return () => {}
        return dir.store.subscribe(() => {
          try { if (tracker) tracker.observe(dir.store.getSnapshot()) } catch (_error) { /* keep the menu usable */ }
          cb()
        })
      }, [dir, tracker])

      const getSnapshot = React.useCallback(() => (dir ? dir.store.getSnapshot() : null), [dir])
      const snap = React.useSyncExternalStore(subscribe, getSnapshot)

      React.useEffect(() => {
        if (!dir) return
        try { Promise.resolve(dir.load()).catch(() => {}) } catch (_error) { /* surfaced on the store */ }
      }, [dir])

      React.useEffect(() => {
        if (dir && snap && tracker) {
          try { tracker.observe(snap) } catch (_error) { /* ignore */ }
        }
      }, [dir, snap, tracker])

      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState(null)

      if (isSubagent || !dir || !snap || !snap.current || !tracker) return null

      const target = tracker.target()
      if (!target) return null

      const entry = findModel(snap.groups, target.provider, target.model)
      const available = entry !== undefined
      const modelName = available && (entry.name || entry.id) ? (entry.name || entry.id) : target.model

      const selecting = busy || snap.status === 'selecting'
      const switchBack = () => {
        if (selecting || !available) return
        setBusy(true)
        setError(null)
        const selection = { provider: target.provider, model: target.model }
        const effort = tracker.effortFor(target)
        if (effortStillDeclared(entry, effort)) selection.reasoningEffort = effort
        Promise.resolve(dir.select(selection)).then((result) => {
          if (result && result.ok === false) {
            const message = result.error && result.error.message ? result.error.message : String(result.error)
            setError(message)
          }
        }).catch((failure) => {
          setError(failure && failure.message ? failure.message : String(failure))
        }).finally(() => { setBusy(false) })
      }

      const hint = error
        ? (t ? t('failed', { message: error }) : '切换失败：' + error)
        : !available
          ? (t ? t('unavailable', { model: modelName }) : '上一个模型 ' + modelName + ' 当前不可用')
          : (t ? t('hint', { model: modelName }) : '点一下切回上一个模型：' + modelName + '（再点一下切回来）')
      const ariaLabel = (t ? t('aria', { model: modelName }) : '上一个模型：' + modelName) + ' · ' + hint

      return h(React.Fragment, null,
        h('style', { key: 'style' }, CSS),
        h('button', {
          key: 'btn',
          type: 'button',
          className: 'dsh-lms-btn' + (error ? ' dsh-lms-err' : '') + (!available ? ' dsh-lms-off' : ''),
          'aria-label': ariaLabel,
          title: hint,
          disabled: selecting || !available,
          onMouseDown: event => event.preventDefault(),
          onClick: switchBack,
        },
          h('svg', {
            key: 'icon',
            className: 'dsh-lms-icon',
            viewBox: '0 0 16 16',
            width: 14,
            height: 14,
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.6,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
            'aria-hidden': true,
          },
            h('path', { key: 'arc', d: 'M3.2 6.2h6.3a3.4 3.4 0 1 1 0 6.8H6.4' }),
            h('path', { key: 'head', d: 'M5.6 3.8 3.2 6.2l2.4 2.4' }),
          ),
          h('span', { key: 'text', className: 'dsh-lms-text' }, modelName),
        ),
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICT), 'last-model-switch: dictionaries')
        ctx.inject(['slots', 'modelDirectories'], (scope) => {
          scope.slots.inject('conversation.input.left', () => scope.slots.register({
            name: 'conversation.input.left',
            id: 'dsh-last-model-switch',
            // Right after dsh-effort-cycle (order 6) when both are installed.
            order: 7,
            locale: NS,
            inject: (sessionId) => ({
              targetSessionId: sessionId,
              getDirectory: (sid) => scope.modelDirectories.directoryFor(sid),
            }),
          }, LastModelSwitch))
        })
      },
      // Exposed for the Node test suite; the Host never reads these.
      _internals: { NS, DICT, STORAGE_PREFIX, PREV_PREFIX, EFFORT_KEY, normalize, sameModel, createTracker, findModel, effortStillDeclared, LastModelSwitch },
    }
  },
})
