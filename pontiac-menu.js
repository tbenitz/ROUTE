import { button } from './ui.js'
import { trialStart } from './pontiac-course.js'
export const trials = [
  ['Full drive', 'I-55 → Pontiac → I-55', trialStart, 0],
  ['Exit 201', 'Lane split and ramp', 152075, 0],
  ['Downtown', 'Crosswalks and corners', 152210, 5336],
  ['Exit 197', 'On-ramp and merge', 152210, 10530],
]
export const tests = [
  [
    'pJoin',
    'Junctions',
    'Turn off I-55 and onto a side street. Look for seams, missing pavement or sudden changes in height.',
  ],
  [
    'pGrain',
    '2K materials',
    'Compare dry and wet asphalt from the hood camera. Watch the texture scale as you turn.',
  ],
  ['pPaint', 'Markings and wear', 'Inspect the merge lines, curbs, gutters, tire tracks and patched cracks.'],
]
export function trialMenu(data, old, sky) {
  return `<div class="pTrial"><div class="pIntro"><span>ILLINOIS &nbsp; / &nbsp; I-55 SOUTH</span><strong>10.0 mi</strong></div>
 <div class="trialPath"><b>201</b><span></span>Pontiac<span></span><b>197</b></div>
 <div class="pChoice"><label>Roads<select id="version"><option value="2k">2K upgrade</option><option value="old" ${old ? 'selected' : ''}>Original</option></select></label>
 <label>Lighting<select id="trialSky">${['Afternoon', 'Low sun', 'Light rain', 'Night'].map((s, i) => '<option value="' + i + '" ' + (i === sky ? 'selected' : '') + '>' + s + '</option>').join('')}</select></label></div>
 ${trials.map(([label, desc], i) => '<div class="pRow"><span><b>' + label + '</b><small>' + desc + '</small></span>' + button('pilot-' + i + '-manual', 'Drive') + button('pilot-' + i + '-guided', 'Ride along', !i) + '</div>').join('')}
 <p><b>P</b> releases the brake. Steer to take over a ride. <b>Tab</b> expands the map. <b>Esc</b> opens the review menu. Regular saves stay untouched.</p>
 <details><summary>Road review &nbsp; <b id="pCount">${count(data)}</b></summary>
 ${tests.map(([key, label, hint]) => '<section class="trial"><label><input type="checkbox" data-pass="' + key + '" ' + (data[key]?.ok ? 'checked' : '') + '> ' + label + '</label><p>' + hint + '</p><input data-note="' + key + '" type="text" maxlength="600" placeholder="What still needs work?" aria-label="Notes for ' + label + '"></section>').join('')}
 <p>Only you approve a pass. Notes and checks stay in this browser.</p></details></div>`
}
export const count = (data) => tests.filter(([key]) => data[key]?.ok).length + ' of 3 accepted'
