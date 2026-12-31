import { button } from './ui.js'
// Stable keys keep notes attached to a test as new scenes are added.
export const checks = [
  [
    'exit',
    'Chicago • leave the expressway',
    '66modern',
    1790,
    14,
    'Release P, slow to 25 mph and follow the amber route right. Try both side streets at 10–15 mph. Take the upper ramp back west. Watch for merging traffic.',
  ],
  [
    'turn',
    'Boston • cars and pedestrians',
    '20',
    1466,
    11,
    'Wait for a red cycle. Watch both sidewalks and crossing cars, then turn right. Check the corners, lane positions and the way traffic yields.',
  ],
  [
    'glass',
    'Chicago • light through windows',
    '66modern',
    2150,
    17,
    'Look right as you pass the shops. Watch for furniture moving in depth, floating glass or a room that looks too bright. Try midnight too.',
    58,
  ],
  [
    'night',
    'Illinois • midnight visibility',
    '66modern',
    1985,
    0,
    'Check stars, oncoming lamps, tail lamps, beam falloff and mirror glare. Change to overcast and verify the stars fade.',
  ],
  [
    'lift',
    'Chicago • elevated highway',
    '66modern',
    1030,
    12,
    'Watch the climb and descent in chase view. Look to the side for the lower roadway and moving traffic. This viaduct is illustrative.',
  ],
  [
    'river',
    'Mississippi River • long crossing',
    '66',
    464025,
    16,
    'Check the transition from approach to deck, the river below, sight lines and guardrails on both shores.',
  ],
  [
    'approach',
    'Colorado • Front Range approach',
    '6',
    3546100,
    14,
    'Look west. Compare the ridge spacing with the pass scene. Watch for terrain shifting as new tiles arrive.',
  ],
  [
    'pass',
    'Colorado • high pass',
    '6',
    3639000,
    12,
    'Inspect the grades, cut slopes and mountain silhouettes. Turn the camera sideways at a bend. Look for trees above the timberline.',
  ],
  [
    'valley',
    'Colorado • western descent',
    '6',
    3798400,
    15,
    'Check the transition toward Glenwood Springs, exposed slopes, valley width and vegetation.',
  ],
  [
    'corn',
    'Illinois • farm plots',
    '66',
    77260,
    13,
    'Look for rows of stalks, distinct field edges, farm setbacks and open space between barns.',
  ],
  [
    'desert',
    'Arizona • dry country',
    '66',
    2933000,
    16,
    'Check plant height variation, exposed rock, asphalt tone and long sight lines.',
  ],
  [
    'work',
    'I-80 • paving crew',
    '80',
    25275,
    11,
    'Watch for the warning sign, drum taper, lane closure, workers and machinery. Stay left until the last drum.',
  ],
  [
    'quiet',
    'I-80 • inactive work site',
    '80',
    29965,
    9,
    'Compare the empty site with the active crew. Check lane continuity and the return to normal speed.',
  ],
  [
    'radar',
    'I-80 • stationary radar',
    '80',
    84960,
    15,
    'Pass the cruiser. It should stay on the shoulder without starting a pursuit.',
  ],
  [
    'breakdown',
    'I-80 • disabled vehicle',
    '80',
    18670,
    14,
    'Look for a stopped pickup with flashing hazards and space to pass.',
  ],
  [
    'border',
    'I-80 • Pennsylvania line',
    '80',
    109280,
    10,
    'Check the state sign at the crossing or the end of the bridge. Watch the change from town to open highway.',
  ],
  [
    'rest',
    'I-80 • roadside services',
    '80',
    87760,
    10,
    'Check the service pullout and parking. Press G while stopped. Compare it with the Chicago exit.',
  ],
  [
    'skyline',
    'Chicago • skyline and setbacks',
    '66modern',
    190,
    18,
    'Check tower variety, distance from the freeway, and the transition from distant masses to nearby streets.',
  ],
  [
    'scale',
    'I-80 • truck scale',
    '80',
    168040,
    12,
    'Inspect the scale deck and truck on the right. This is a roadside scene. Inspection routing and state-specific signage are pending.',
  ],
  [
    'flow',
    'Contraflow and complex interchanges',
    null,
    0,
    0,
    'Next pass. Verify signed crossovers with separated opposing traffic, flyovers, loops and lane-by-lane guidance.',
  ],
  [
    'survey',
    'Landmark and plant accuracy',
    null,
    0,
    0,
    'Next pass. Match actual tower footprints, bridge profiles and species to geolocated references. Check treelines, planting seasons and skyline continuity.',
  ],
  [
    'performance',
    'Chromebook road test',
    null,
    0,
    0,
    'Test a long drive in Eco and Balanced. Record stutters, frame rate, memory pressure and any missing textures.',
  ],
]
export function reviewHTML(data, active) {
  const count = checks.filter(([key]) => data[key]?.ok).length
  return (
    `<div class="reviewIntro"><b id="passed">${count} of ${checks.length} accepted</b><p>Only your checks count. Notes stay in this browser. Test drives start parked and leave trip checkpoints untouched. ${active ? 'Starting a test saves and leaves your current trip.' : ''}</p><a href="https://github.com/tbenitz/ROUTE/blob/main/REALISM.md" target="_blank" rel="noopener">Open the full test plan ↗</a></div>` +
    checks
      .map(
        ([key, title, id, s, hr, text], i) =>
          `<section class="trial"><div><label><input type="checkbox" data-pass="${key}" ${data[key]?.ok ? 'checked' : ''}> ${title}</label>${id ? button('scout-' + i, 'Test drive') : '<small>Pending</small>'}</div><p>${text}</p><input type="text" maxlength="600" data-note="${key}" placeholder="What still needs work?" aria-label="Notes for ${title}"></section>`,
      )
      .join('')
  )
}
export function streetMap(canvas, sim, h) {
  canvas.hidden = !h
  if (!h) return
  const ctx = canvas.getContext('2d'),
    c = sim.car
  ctx.clearRect(0, 0, 320, 410)
  const scale = h.high ? 0.66 : 1.4
  const X = (x) => 42 + x * 1.58,
    Y = (s) => 205 - (s - h.m) * scale
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  function line(points, col, w) {
    ctx.beginPath()
    for (const [s, x] of points) ctx.lineTo(X(x), Y(s))
    ctx.lineWidth = w
    ctx.strokeStyle = col
    ctx.stroke()
  }
  line(
    [
      [h.m - 330, 0],
      [h.m + 330, 0],
    ],
    '#899aa4',
    24,
  )
  for (const l of h.lines) line(l.points, l.one ? '#ffca64' : '#ced7dc', l.one ? 8 : 10)
  if (h.services) {
    ctx.fillStyle = '#95d9ef'
    ctx.font = 'bold 20px sans-serif'
    ctx.fillText('GAS', X(h.front + 11), Y(h.m - 46))
  }
  ctx.fillStyle = '#ffca64'
  ctx.font = 'bold 19px sans-serif'
  ctx.fillText('↑ WEST', 73, 26)
  for (const t of sim.local) {
    ctx.beginPath()
    ctx.arc(X(t.x), Y(t.s), 4, 0, 7)
    ctx.fillStyle = '#ef856c'
    ctx.fill()
  }
  ctx.save()
  ctx.translate(X(c.x), Y(c.s))
  ctx.rotate(c.yaw)
  ctx.beginPath()
  ctx.moveTo(0, -15)
  ctx.lineTo(-10, 10)
  ctx.lineTo(0, 6)
  ctx.lineTo(10, 10)
  ctx.closePath()
  ctx.fillStyle = '#ffcc57'
  ctx.strokeStyle = '#17191c'
  ctx.lineWidth = 3
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}
