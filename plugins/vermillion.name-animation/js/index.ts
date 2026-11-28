/// <reference types="@valenced/types" />
import Page from '@valenced/components/Page'
import { FileModule } from '@valenced/discord/native'
import { renderMobileGif } from './renderer-mobile.js'
import { deliverGif, UploadStatusError } from './delivery'

const styles = ['gold', 'chrome', 'ember', 'terminal', 'synthwave', 'glitch']
let unregister: (() => void) | undefined
let active = false
let generation = 0
let currentRun: { controller: AbortController } | undefined
let selectedStyle = 'gold'
let diagnostics: string[] = []

// Store only fixed stage labels, safe error classes, and HTTP status codes.
// Never record input, channel identifiers, auth material, paths, or raw exceptions.
function record(message: string) { diagnostics = [...diagnostics, message].slice(-12) }
function errorClass(error: unknown): string {
 if (error instanceof TypeError) return 'TypeError'
 if (error instanceof RangeError) return 'RangeError'
 if (error instanceof ReferenceError) return 'ReferenceError'
 if (error instanceof Error) return 'Error'
 return 'UnknownError'
}

export function createCommand(api: any) {
 const notify = (text: string, variant: 'default' | 'success' | 'critical' = 'default') => {
  try { api.unscoped.discord.actions.ToastActionCreators.open('vermillion.name-animation', { text, variant }) } catch {}
 }
 return {
  name: 'nameanimation', displayName: 'nameanimation', description: 'Generate and send an offline name GIF.', displayDescription: 'Generate and send an offline name GIF.', applicationId: '-1', inputType: 1, type: 1, shouldHide: () => false,
  options: [{ name: 'text', displayName: 'text', description: 'Text to animate (up to 48 characters)', displayDescription: 'Text to animate (up to 48 characters)', type: 3, required: true }],
  execute: async (options: any[], context: any) => {
   if (currentRun || !active) { record('command: busy or stopped'); notify('Name animation is busy or stopped.', 'critical'); return }
   const text = options?.find((o: any) => o.name === 'text')?.value
   const channelId = context?.channel?.id ?? context?.channelId
   if (typeof text !== 'string' || !/^\d{1,20}$/.test(channelId || '')) { record('command: missing text or channel'); notify('Name animation: missing text or channel.', 'critical'); return }
   let stage = 'setup'
   let owner: { controller: AbortController } | undefined
   const run = generation
   try {
    owner = { controller: new AbortController() }
    currentRun = owner
    stage = 'render'; record('render: started')
    const rendered = await renderMobileGif({ text, style: selectedStyle, speed: 'normal', includeBase64: true })
    record('render: complete')
    if (!active || run !== generation) return
    stage = 'prepare'; record('prepare: started')
    const result = await deliverGif({
     files: {
      writeFile: (location, path, data, encoding) => FileModule.writeFile(location, path, data, encoding),
      removeFile: (location, path) => FileModule.removeFile(location, path),
     },
     onStage: next => { stage = next; record(`${next}: started`) },
     getToken: () => { if (!active || run !== generation) throw new Error('Plugin stopped'); const f = api.unscoped.modules.finders; const found = f.lookupModule(f.filters.withProps('getToken')); const store = Array.isArray(found) ? found[0] : null; return store?.getToken?.() },
     fetch: (url, init) => fetch(url, init), createFormData: () => new FormData(),
    }, { channelId, base64: rendered.base64, signal: owner.controller.signal })
    if (active && run === generation) {
     record(result === 'sent' ? 'upload: sent' : 'run: cancelled')
     notify(result === 'sent' ? 'Name animation sent.' : 'Name animation cancelled.', result === 'sent' ? 'success' : 'default')
    }
   } catch (error) {
    if (active && run === generation) {
     const code = error instanceof UploadStatusError && error.status ? ` HTTP ${error.status}` : ''
     record(`${stage}: failed (${errorClass(error)}${code})`)
     notify(`Name animation failed at ${stage}. See plugin diagnostics.`, 'critical')
    }
   } finally { if (currentRun === owner) currentRun = undefined }
  },
 }
}

export default plugin({
 start(api) {
  if (active) return
  active = true; generation++; record('plugin: started')
  try {
   const commands = api.commands?.commands
   if (typeof commands?.registerCommand !== 'function') throw new Error('Command library unavailable')
   unregister = commands.registerCommand(createCommand(api)); record('command: registered')
  } catch (error) { record(`command: registration failed (${errorClass(error)})`); api.plugin?.reportError?.(error) }
 },
 stop() { active = false; generation++; const owner = currentRun; currentRun = undefined; owner?.controller.abort(); unregister?.(); unregister = undefined; record('plugin: stopped') },
 SettingsComponent({ api }) {
  const { React, ReactNative: RN } = api.unscoped.react
  const [, update] = React.useState(0)
  const button = (label: string, onPress: () => void, selected = false) => React.createElement(RN.Pressable, { key: label, onPress, style: { padding: 12, marginHorizontal: 16, marginVertical: 3, backgroundColor: selected ? '#405a86' : '#333', borderRadius: 6 } }, React.createElement(RN.Text, { style: { color: 'white' } }, label))
  return React.createElement(Page, null,
   React.createElement(RN.Text, { style: { margin: 16, color: 'white' } }, `Style: ${selectedStyle}. Use /nameanimation to generate and send a GIF directly.`),
   ...styles.map(style => button(style, () => { selectedStyle = style; update((n: number) => n + 1) }, selectedStyle === style)),
   React.createElement(RN.Text, { selectable: true, style: { margin: 16, color: 'white' } }, `Diagnostics (current session only)\n${diagnostics.length ? diagnostics.join('\n') : 'No events yet.'}`),
   button('Clear diagnostics', () => { diagnostics = []; update((n: number) => n + 1) }))
 },
})
