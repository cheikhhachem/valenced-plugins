/// <reference types="@valenced/types" />
import Page from '@valenced/components/Page'
import { Design } from '@valenced/discord/design'
import { FileModule } from '@valenced/discord/native'
import { renderMobileGif } from './renderer-mobile.js'
import { deliverGif } from './delivery'

const styles = ['gold', 'chrome', 'ember']
let unregister: (() => void) | undefined
let active = false
let generation = 0
let sheetSequence = 0
let currentRun: { controller: AbortController; cancelPreview?: () => void } | undefined
let selectedStyle = 'gold'

// Renderer contract: renderMobileGif({text, style, speed:'normal'}) returns
// {base64:string} or a Promise of that object, with standard GIF base64 (no URI prefix).
export function createCommand(api: any) {
 const notify = (text: string, variant: 'default' | 'success' | 'critical' = 'default') => api.unscoped.discord.actions.ToastActionCreators.open('vermillion.name-animation', { text, variant })
 return {
  name: 'nameanimation', displayName: 'nameanimation', description: 'Preview an offline name animation before sending.', displayDescription: 'Preview an offline name animation before sending.', applicationId: '-1', inputType: 1, type: 1, shouldHide: () => false,
  options: [{ name: 'text', displayName: 'text', description: 'Text to animate (up to 48 characters)', displayDescription: 'Text to animate (up to 48 characters)', type: 3, required: true }],
  execute: async (options: any[], context: any) => {
   if (currentRun || !active) { notify('Name animation is busy or stopped.', 'critical'); return }
   const text = options?.find((o: any) => o.name === 'text')?.value
   const channelId = context?.channel?.id ?? context?.channelId
   if (typeof text !== 'string' || !/^\d{1,20}$/.test(channelId || '')) { notify('Name animation: missing text or channel.', 'critical'); return }
   const owner = { controller: new AbortController(), cancelPreview: undefined as (() => void) | undefined }
   currentRun = owner
   const run = generation
   try {
    const rendered = await renderMobileGif({ text, style: selectedStyle, speed: 'normal', includeBase64: true })
    if (!active || run !== generation) return
    const result = await deliverGif({
     files: FileModule,
     confirmPreview: ({uri, channelId: target}) => new Promise<boolean>(resolve => {
      if (!active || run !== generation) { resolve(false); return }
      const { React, ReactNative: RN } = api.unscoped.react
      let finished = false
      const sheetKey = `name-animation-preview-${++sheetSequence}`
      const timer = setTimeout(() => settle(false), 30000)
      const settle = (answer: boolean) => { if (finished) return; finished = true; clearTimeout(timer); owner.cancelPreview = undefined; resolve(answer && active && run === generation && !owner.controller.signal.aborted); try { api.unscoped.discord.actions.ActionSheetActionCreators.hideActionSheet(sheetKey) } catch {} }
      owner.cancelPreview = () => settle(false)
      function Preview() {
       if (finished || !active || run !== generation) { try { api.unscoped.discord.actions.ActionSheetActionCreators.hideActionSheet(sheetKey) } catch {} return null }
       try {
       const [loaded, setLoaded] = React.useState(false)
       const [failed, setFailed] = React.useState(false)
       React.useEffect(() => () => settle(false), [])
       const button = (label: string, handler: () => void, disabled = false) => React.createElement(RN.Pressable, { onPress: handler, disabled, style: { padding: 14, margin: 4, backgroundColor: disabled ? '#555' : '#405a86', borderRadius: 8 } }, React.createElement(RN.Text, { style: { color: 'white' } }, label))
       return React.createElement(Design.BottomSheet, { scrollable: true },
        React.createElement(RN.Text, { style: { color: 'white', margin: 12 } }, `Preview · channel ${target}`),
        React.createElement(RN.Image, { source: { uri }, style: { width: 320, height: 106, alignSelf: 'center' }, resizeMode: 'contain', onLoad: () => setLoaded(true), onError: () => { setLoaded(false); setFailed(true) } }),
        failed ? React.createElement(RN.Text, { style: { color: 'white', margin: 12 } }, 'Preview failed to load; sending is disabled.') : null,
        button('Send GIF', () => settle(true), !loaded || failed), button('Cancel', () => settle(false)))
       } catch { settle(false); return null }
      }
      try { Promise.resolve(api.unscoped.discord.actions.ActionSheetActionCreators.openLazy(Promise.resolve({default: Preview}), sheetKey, {})).catch(() => settle(false)) } catch { settle(false) }
     }),
     getToken: () => { if (!active || run !== generation) throw new Error('Plugin stopped'); const f = api.unscoped.modules.finders; const found = f.lookupModule(f.filters.withProps('getToken')); const store = Array.isArray(found) ? found[0] : null; return store?.getToken?.() },
     fetch: (url, init) => fetch(url, init), createFormData: () => new FormData(),
    }, { channelId, base64: rendered.base64, signal: owner.controller.signal })
    if (active && run === generation) notify(result === 'sent' ? 'Name animation sent.' : 'Name animation cancelled.', result === 'sent' ? 'success' : 'default')
   } catch (error) { if (active && run === generation) notify('Name animation failed.', 'critical') }
   finally { if (currentRun === owner) currentRun = undefined }
  },
 }
}

export default plugin({
 start(api) {
  if (active) return
  active = true; generation++
  try {
   const commands = api.commands?.commands
   if (typeof commands?.registerCommand !== 'function') throw new Error('Command library unavailable')
   unregister = commands.registerCommand(createCommand(api))
  } catch (error) { api.plugin?.reportError?.(error) }
 },
 stop() { active = false; generation++; const owner = currentRun; currentRun = undefined; owner?.controller.abort(); owner?.cancelPreview?.(); unregister?.(); unregister = undefined },
 SettingsComponent({ api }) {
  const { React, ReactNative: RN } = api.unscoped.react
  const [, update] = React.useState(0)
  return React.createElement(Page, null,
   React.createElement(RN.Text, { style: { margin: 16, color: 'white' } }, `Style: ${selectedStyle}. Select a style, then run /nameanimation in a channel. Nothing is sent until you confirm the loaded preview.`),
   ...styles.map(style => React.createElement(RN.Pressable, { key: style, onPress: () => { selectedStyle = style; update((n: number) => n + 1) }, style: { padding: 12, marginHorizontal: 16, backgroundColor: selectedStyle === style ? '#405a86' : '#333', borderRadius: 6 } }, React.createElement(RN.Text, { style: { color: 'white' } }, style))))
 },
})
