import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

const run = promisify(execFile)
const electron = createRequire(import.meta.url)('electron') as string

it('aligns the command header in the workspace for every process state', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'mira-command-layout-'))
  try {
    await build({ stdin: { contents: fixture, resolveDir: process.cwd(), loader: 'tsx' }, outfile: resolve(directory, 'fixture.js'), bundle: true, jsx: 'automatic', loader: { '.png': 'dataurl', '.svg': 'dataurl' } })
    await run(resolve('node_modules/.bin/tailwindcss'), ['-i', resolve('apps/harness-react/src/styles/app.css'), '-o', resolve(directory, 'fixture.css'), '--minify'])
    await writeFile(resolve(directory, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"></head><body><div id="root"></div><script src="fixture.js"></script></body></html>')
    await writeFile(resolve(directory, 'main.cjs'), main)
    const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; delete env.NODE_OPTIONS
    const { stdout } = await run(electron, [resolve(directory, 'main.cjs')], { env, timeout: 20000 })
    const results = JSON.parse(stdout.split('\n').find(line => line.startsWith('COMMAND_LAYOUT='))!.slice('COMMAND_LAYOUT='.length))
    expect(results).toHaveLength(12)
    for (const item of results) {
      expect(item.marginBottom, JSON.stringify(item)).toBe('0px')
      expect(Math.abs(item.titleCenter - item.statusCenter), JSON.stringify(item)).toBeLessThan(1)
      expect(Math.abs(item.titleCenter - item.iconCenter), JSON.stringify(item)).toBeLessThan(1)
    }
  } finally { await rm(directory, { recursive: true, force: true }) }
}, 30000)

const fixture = `
import React from 'react'
import {createRoot} from 'react-dom/client'
import {flushSync} from 'react-dom'
import {MiraCommandPane} from './apps/harness-react/src/components/workspace/MiraCommandPane'
const root=createRoot(document.getElementById('root'))
window.renderState=(mode,status,dark)=>{
 document.documentElement.classList.toggle('dark',dark)
 const tool={id:'tool',runId:'run',tool:'bash',status:'ok',createdAt:1,commandJob:{mode,status,revision:1,startedAt:Date.now()}}
 const session={id:'task',toolCalls:[tool],messages:[]}
 flushSync(()=>root.render(<aside className="pilot-inspector"><MiraCommandPane session={session} sessionId="task" runId="run" toolId="tool" active /></aside>))
 const header=document.querySelector('.mira-command-pane > header'), title=header.querySelector('h2'), state=header.querySelector('[role=status]'), icon=header.firstElementChild
 const center=element=>{const r=element.getBoundingClientRect();return r.top+r.height/2}
 return {mode,status,dark,marginBottom:getComputedStyle(title).marginBottom,titleCenter:center(title),statusCenter:center(state),iconCenter:center(icon)}
}
`
const main = `
const {app,BrowserWindow}=require('electron')
const path=require('node:path')
app.setPath('userData',path.join(__dirname,'profile'))
app.whenReady().then(async()=>{
 const window=new BrowserWindow({width:1000,height:700,show:false})
 try { await window.loadFile(path.join(__dirname,'index.html')); const results=[]
 for(const dark of [false,true])for(const mode of ['foreground','background'])for(const status of ['running','failed','cancelled']) results.push(await window.webContents.executeJavaScript('window.renderState('+JSON.stringify(mode)+','+JSON.stringify(status)+','+dark+')'))
 console.log('COMMAND_LAYOUT='+JSON.stringify(results)); app.quit()
 }catch(error){console.error(error.stack);app.exit(1)}
})
`
