const cardType = 'solar-shade-flow-card';
const kinds = {
  solar: 'Solar array', battery: 'Battery', grid: 'Grid', house: 'House',
  load: 'Load', bus: 'Power bus', chimney: 'Chimney', flue: 'Metal flue',
};
const kindDescriptions = {
  solar: 'A group of panels on the roof linked to a solar production reading.',
  battery: 'A home battery with charge or discharge power and an optional charge level.',
  grid: 'The grid connection, linked to your import and export power reading.',
  house: 'Your whole-home power reading.',
  load: 'A separately measured device, such as an EV charger or heat pump.',
  bus: 'A junction that totals its connected power flows. Tap its badge to see inputs and outputs.',
  chimney: 'A square chimney or other obstruction that casts a shadow.',
  flue: 'A round pipe that casts a shadow, with an optional rain cap.',
};
const colors = {
  solar: '#f5cf75', battery: '#8de2b8', grid: '#8acafa', house: '#f1f6fc',
  load: '#c5b2f8', bus: '#c5b2f8', chimney: '#c2b3a2', flue: '#c2b3a2',
};
const defaults = { image: '', aspect: 1.67, width_m: 20, scale_calibrated: false, north: 0, show_north: false, objects: [], flows: [], roof_sections: [] };
const shadeObject = kind => kind === 'chimney' || kind === 'flue';
const escape = value => String(value ?? '').replace(/[&<>"']/g,
  character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const radians = degrees => degrees * Math.PI / 180;
const degrees = value => value * 180 / Math.PI;
// getRandomValues is available when Home Assistant is served over plain HTTP.
const id = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
  byte => byte.toString(16).padStart(2, '0')).join('');
const labels = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const powerLabels = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const imageAspect = config => clamp(Number(config.aspect) || defaults.aspect, 0.5, 5);
const layoutFields = new Set(['x', 'y', 'size_x', 'size_y']);
const feetInMetres = 0.3048;
const inchesInMetres = 0.0254;
const metresAcross = (config, key) => Number(config.width_m) /
  (key === 'y' || key === 'size_y' ? imageAspect(config) : 1);
const northAngle = config => ((Number(config.north) || 0) % 360 + 360) % 360 || 0;
const photoTypes = ['image/jpeg', 'image/png', 'image/gif'];
const photoAccept = photoTypes.join(',');
const powerUnits = new Map([['W', 1], ['kW', 1000], ['MW', 1e6]]);
const defaultMinimumFlowWatts = 20;
const defaultFlowColor = '#a8ddef';
const flowPatterns = {
  default: { label: 'Default (short dashes)', dash: '7 23', period: 30 },
  dotted: { label: 'Dotted', dash: '1 14', period: 15 },
  dashed: { label: 'Dashed', dash: '15 15', period: 30 },
  solid: { label: 'Solid', dash: '10 30', period: 40 },
};
const flowPattern = flow => Object.hasOwn(flowPatterns, flow.pattern) ? flow.pattern : 'default';
const flowColor = flow => /^#[0-9a-f]{6}$/i.test(flow.color) ? flow.color : defaultFlowColor;
const flowGlowOptions = { none: 'None', path: 'Entire path', dots: 'Moving dots' };
const flowGlow = flow => flow.glow === true ? 'path'
  : Object.hasOwn(flowGlowOptions, flow.glow) ? flow.glow : 'none';
const minFlowSpeed = 0.25;
const maxFlowSpeed = 4;
function flowSpeed(config) {
  const speed = Number(config.flow_speed);
  return Number.isFinite(speed) && speed > 0 ? clamp(speed, minFlowSpeed, maxFlowSpeed) : 1;
}
function solarCapacityWatts(object) {
  const watts = Number(object.rated_dc_watts);
  return object.kind === 'solar' && Number.isFinite(watts) && watts > 0 ? watts : null;
}
const entityPageSize = 30;
const arrayRect = (object, sceneHeight) =>
  `x="${object.x * 10 - object.size_x * 5}" y="${(object.y - object.size_y / 2) * sceneHeight / 100}"
    width="${object.size_x * 10}" height="${object.size_y * sceneHeight / 100}" rx="4"`;

function sceneSize(config) {
  return { width: 1000, height: 1000 / imageAspect(config) };
}

const textContext = document.createElement('canvas').getContext('2d');

function measureText(text, size = 16, weight = 600) {
  if (!textContext?.measureText) return Array.from(text).length * size * .6;
  textContext.font = `${weight} ${size}px system-ui,sans-serif`;
  return textContext.measureText(text).width;
}

const objectTitle = object => object?.label || kinds[object?.kind] || object?.kind || 'Reading';
const chargeMeterSpace = 32;
const chargeMeterFillHeight = 24;
const hasChargeMeter = object => object.kind === 'battery' && Boolean(object.secondary_entity);

function badgeLayout(object, { width, height }) {
  const title = objectTitle(object);
  const text = title.trim().replace(/\s+/g, ' ');
  const chargeSpace = hasChargeMeter(object) ? chargeMeterSpace : 0;
  const badgeWidth = clamp(Math.ceil(measureText(text)) + 20 + chargeSpace, object.secondary_entity ? 150 : 132, 240);
  const available = badgeWidth - 20 - chargeSpace;
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const joined = line ? `${line} ${word}` : word;
    if (measureText(joined) <= available) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const character of word) {
      if (measureText(line + character) > available) {
        lines.push(line);
        line = '';
      }
      line += character;
      if (lines.length === 3) break;
    }
    if (lines.length === 3) break;
  }
  if (lines.length === 3) {
    let last = lines[2];
    while (measureText(last + '…') > available) last = last.slice(0, -1);
    lines[2] = last + '…';
  } else lines.push(line);
  const badgeHeight = 53 + 17 * (lines.length - 1);
  const offset = object.kind === 'solar' ? object.badge_offset : null;
  const x = (object.x + (Number(offset?.x) || 0)) * width / 100;
  const y = (object.y + (Number(offset?.y) || 0)) * height / 100;
  return {
    x: clamp(x, badgeWidth / 2 + 2, width - badgeWidth / 2 - 2),
    y: clamp(y, badgeHeight / 2 + 2, height - badgeHeight / 2 - 2),
    width: badgeWidth, height: badgeHeight, title, lines,
  };
}

function badgeRect(badge, x = badge.x, y = badge.y) {
  return `x="${x - badge.width / 2}" y="${y - badge.height / 2}"
    width="${badge.width}" height="${badge.height}" rx="9"`;
}

const objectKey = key => key.startsWith('badge:') ? key.slice(6) : key;

function imageUrl(value) {
  if (!value) return '';
  if (/^data:image\/(jpeg|png|gif);base64,/i.test(value)) return value;
  try {
    const url = new URL(value, document.baseURI);
    if (url.protocol === 'file:' && document.location.protocol === 'file:') return url.href;
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function powerInWatts(state) {
  const multiplier = powerUnits.get(state?.attributes?.unit_of_measurement);
  if (!multiplier || !state.state?.trim()) return null;
  const watts = Number(state.state) * multiplier;
  return Number.isFinite(watts) ? watts : null;
}

function formatPower(watts) {
  return Math.abs(watts) >= 1000 ? `${powerLabels.format(watts / 1000)} kW` : `${powerLabels.format(watts)} W`;
}

const powerDirections = {
  grid: { positive: 'Import', negative: 'Export' },
  battery: { positive: 'Out', negative: 'In' },
};

function formatBadgePower(object, watts) {
  const directions = powerDirections[object.kind];
  if (!directions) return formatPower(watts);
  if (watts === 0) return '0 W';
  const positive = (watts > 0) !== (object.reverse_power === true);
  return `${formatPower(Math.abs(watts))} ${positive ? directions.positive : directions.negative}`;
}

function minimumFlowWatts(config) {
  const watts = Number(config.minimum_flow_w ?? defaultMinimumFlowWatts);
  return config.minimum_flow_w === '' || !Number.isFinite(watts) || watts < 0 ? defaultMinimumFlowWatts : watts;
}

const flowReversed = (flow, watts) => (watts < 0) !== Boolean(flow.reverse);

function busPower(id, flows, states, titles) {
  const summary = { incoming: [], outgoing: [], idle: [], unavailable: [], input: 0, output: 0 };
  for (const flow of flows) {
    const fromBus = flow.from === id;
    if (fromBus === (flow.to === id)) continue;
    const label = titles.get(fromBus ? flow.to : flow.from) ?? 'Unknown object';
    const watts = powerInWatts(states[flow.entity]);
    if (watts === null) {
      summary.unavailable.push({ label, value: flow.entity ? 'Unavailable' : 'No power entity' });
    } else if (watts === 0) {
      summary.idle.push({ label, value: '0 W' });
    } else if (fromBus === flowReversed(flow, watts)) {
      summary.input += Math.abs(watts);
      summary.incoming.push({ label, value: formatPower(Math.abs(watts)) });
    } else {
      summary.output += Math.abs(watts);
      summary.outgoing.push({ label, value: formatPower(Math.abs(watts)) });
    }
  }
  summary.hasReadings = Boolean(summary.incoming.length || summary.outgoing.length || summary.idle.length);
  return summary;
}

function busBadge(summary) {
  if (!summary.hasReadings) return summary.unavailable.length ? 'Unavailable' : 'No flows';
  return `${formatPower(summary.output)} out${summary.unavailable.length ? ' · partial' : ''}`;
}

function flowMarkup(path, flow, index, label) {
  if (!path) return '';
  const pattern = flowPattern(flow);
  const color = flowColor(flow);
  const customColor = flow.color === color;
  const glow = flowGlow(flow);
  return `<g class="flow" data-flow-track="${index}" data-pattern="${pattern}" data-glow="${glow}"
    ${flow.animate === false ? 'data-stationary' : ''}
    style="--flow-color:${color};--flow-base-color:${customColor ? color : '#91a9b8'};--flow-dashes:${flowPatterns[pattern].dash}">
    ${glow === 'path' ? `<path class="flow-glow flow-glow-wide" d="${path}"/><path class="flow-glow" d="${path}"/>` : ''}
    <path class="flow-base" d="${path}"/><path class="flow-pulse" data-flow="${index}" d="${path}"/>
    ${label ? `<path class="flow-info-hit" d="${path}" data-flow-info="${index}" role="button"
      tabindex="0" aria-label="${escape(label)}" aria-expanded="false" aria-controls="flow-details"/>` : ''}
  </g>`;
}

const roofShapes = { flat: 'Level', shed: 'Single slope', gable: 'Gable', hip: 'Hip' };
const roofPoint = (point, { width, height }) => [point[0] * width, point[1] * height];
const roofVector = (a, b) => [b[0] - a[0], b[1] - a[1]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const alongRoof = (point, vector, length) => point.map((value, axis) => value + vector[axis] * length);
const roofPoints = points => points.map(point => point.map(value => value.toFixed(2)).join(',')).join(' ');

function roofFrame(section, scene) {
  const points = section?.points;
  if (points?.length !== 3 || !points.every(point => Array.isArray(point) && point.length === 2 &&
    point.every(value => Number.isFinite(value) && value >= 0 && value <= 1))) return null;
  const [origin, end, opposite] = points.map(point => roofPoint(point, scene));
  const edge = roofVector(origin, end);
  const width = Math.hypot(...edge);
  if (width < 5) return null;
  const u = edge.map(value => value / width);
  const normal = [-u[1], u[0]];
  const depth = dot(roofVector(origin, opposite), normal);
  if (Math.abs(depth) < 5) return null;
  const v = normal.map(value => value * Math.sign(depth));
  const height = Math.abs(depth);
  const fromLocal = ([x, y]) => alongRoof(alongRoof(origin, u, x), v, y);
  const boundary = [[0, 0], [width, 0], [width, height], [0, height]];
  return { origin, u, v, width, height, fromLocal, boundary };
}

// Clip a convex polygon at a line, keeping the side where distance is nonnegative.
function cutRoofPolygon(points, distance) {
  return points.flatMap((end, index) => {
    const start = points[(index + points.length - 1) % points.length];
    const a = distance(start), b = distance(end);
    const kept = b >= -1e-7 ? [end] : [];
    if ((a < -1e-7) !== (b < -1e-7)) {
      const fraction = a / (a - b);
      kept.unshift(alongRoof(start, roofVector(start, end), fraction));
    }
    return kept;
  });
}

function roofRidgeDirection(section, frame) {
  if (!section.auto_ridge && (section.ridge === 'first' || section.ridge === 'across')) return section.ridge;
  return frame && frame.height > frame.width ? 'across' : 'first';
}

function roofSections(config, scene) {
  const scale = scene.width / Math.max(1, Number(config.width_m) || 20);
  return (Array.isArray(config.roof_sections) ? config.roof_sections : []).flatMap((section, index) => {
    const frame = roofFrame(section, scene);
    if (!frame) return [];
    const { origin, u, v, width, height, boundary, fromLocal } = frame;
    const kind = Object.hasOwn(roofShapes, section.kind) ? section.kind : 'gable';
    const pitch = clamp(Number(section.pitch) || 0, 0, 65);
    const slope = Math.tan(radians(pitch));
    const eaveZ = clamp(Number(section.eave_m) || 0, 0, 30) * scale;
    const sides = [
      [0, slope, 0], [0, -slope, height * slope],
      [slope, 0, 0], [-slope, 0, width * slope],
    ];
    const ridgeAlongFirst = roofRidgeDirection(section, frame) === 'first';
    const run = ridgeAlongFirst ? height : width;
    const ridgeFraction = clamp(Number(section.ridge_position) || .5, .1, .9);
    const ridgeHeight = slope * run / 2;
    const nearPitch = ridgeHeight / (run * ridgeFraction);
    const farPitch = ridgeHeight / (run * (1 - ridgeFraction));
    const gable = ridgeAlongFirst
      ? [[0, nearPitch, 0], [0, -farPitch, run * farPitch]]
      : [[nearPitch, 0, 0], [-farPitch, 0, run * farPitch]];
    // On a hip, the lowest of all four rising planes sets the ridge and hips.
    const planes = kind === 'flat' || !slope ? [[0, 0, 0]]
      : kind === 'shed' ? [sides[[1, 0, 3, 2][section.high] ?? 0]]
        : kind === 'hip' ? sides : gable;
    const faces = planes.map(([xSlope, ySlope, intercept], faceIndex) => {
      const local = planes.reduce((polygon, [a, b, c]) => cutRoofPolygon(
        polygon, ([x, y]) => (a - xSlope) * x + (b - ySlope) * y + c - intercept,
      ), boundary);
      const gradient = [u[0] * xSlope + v[0] * ySlope, u[1] * xSlope + v[1] * ySlope];
      const heightAt = point => eaveZ + intercept + dot(gradient, roofVector(origin, point));
      return { id: 'roof-face-' + index + '-' + faceIndex, points: local.map(fromLocal), gradient, heightAt };
    });
    const ridge = kind === 'gable' ? (ridgeAlongFirst
      ? [[0, height * ridgeFraction], [width, height * ridgeFraction]]
      : [[width * ridgeFraction, 0], [width * ridgeFraction, height]]) : null;
    return [{ ...frame, index, points: boundary.map(fromLocal), faces, ridge: ridge?.map(fromLocal),
      ridgeAlongFirst }];
  });
}

const roofArea = polygon => polygon.reduce((area, point, index) => {
  const next = polygon[(index + 1) % polygon.length];
  return area + point[0] * next[1] - point[1] * next[0];
}, 0) / 2;
const roofHasArea = polygon => polygon.length >= 3 && Math.abs(roofArea(polygon)) > .05;
const roofBounds = polygon => {
  const x = polygon.map(point => point[0]), y = polygon.map(point => point[1]);
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
};
const roofsOverlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

function subtractRoofPolygon(polygon, cover) {
  if (!roofsOverlap(roofBounds(polygon), roofBounds(cover))) return [polygon];
  const winding = Math.sign(roofArea(cover));
  const halfPlanes = cover.flatMap((start, index) => {
    const [dx, dy] = roofVector(start, cover[(index + 1) % cover.length]);
    return Math.hypot(dx, dy) > 1e-6
      ? [([x, y]) => winding * (dx * (y - start[1]) - dy * (x - start[0]))] : [];
  });
  const overlap = halfPlanes.reduce((part, side) => cutRoofPolygon(part, side), polygon);
  if (!roofHasArea(overlap)) return [polygon];
  const pieces = [];
  let remainder = polygon;
  for (const side of halfPlanes) {
    const outside = cutRoofPolygon(remainder, point => -side(point));
    if (roofHasArea(outside)) pieces.push(outside);
    remainder = cutRoofPolygon(remainder, side);
  }
  return pieces;
}

// Cut away portions of a face that lie under a different section.
function visibleRoofFaces(sections) {
  const all = sections.flatMap(section => section.faces.filter(face => roofHasArea(face.points))
    .map(face => ({ ...face, section: section.index, bounds: roofBounds(face.points) })));
  return all.flatMap(face => {
    let parts = [face.points];
    for (const other of all) {
      if (other.section === face.section || !roofsOverlap(face.bounds, other.bounds)) continue;
      const difference = point => other.heightAt(point) - face.heightAt(point);
      const differences = other.points.map(difference);
      const coplanar = differences.every(value => Math.abs(value) < 1e-5);
      if (coplanar && other.section > face.section) continue;
      if (Math.max(...differences) < -1e-5) continue;
      const cover = coplanar ? other.points : cutRoofPolygon(other.points, difference);
      if (roofHasArea(cover)) parts = parts.flatMap(part => subtractRoofPolygon(part, cover));
      if (!parts.length) break;
    }
    return parts.length ? [{ ...face, parts }] : [];
  });
}

const roofFacePath = face => face.parts.map(part => 'M' + roofPoints(part) + 'Z').join('');

function roofSeams(faces) {
  const seams = [];
  for (const [index, face] of faces.entries()) for (const other of faces.slice(index + 1)) {
    const normal = roofVector(face.gradient, other.gradient);
    const norm = Math.hypot(...normal);
    if (norm < 1e-7) continue;
    const delta = point => other.heightAt(point) - face.heightAt(point);
    const start = normal.map(value => -delta([0, 0]) * value / (norm * norm));
    const tangent = [-normal[1] / norm, normal[0] / norm];
    const alongJoin = part => part.filter(point => Math.abs(delta(point)) < 1e-4)
      .map(point => dot(point, tangent));
    for (const a of face.parts.map(alongJoin).filter(interval => interval.length > 1)) {
      for (const b of other.parts.map(alongJoin).filter(interval => interval.length > 1)) {
        const from = Math.max(Math.min(...a), Math.min(...b));
        const to = Math.min(Math.max(...a), Math.max(...b));
        if (to - from > .25) seams.push({ points: [alongRoof(start, tangent, from), alongRoof(start, tangent, to)],
          valley: face.section !== other.section });
      }
    }
  }
  return seams;
}

function constrainRoofDrag(before, after, scene) {
  let fraction = 1;
  before.forEach((point, index) => {
    const delta = roofVector(point, after[index]);
    [scene.width, scene.height].forEach((limit, axis) => {
      if (!delta[axis]) return;
      const boundary = delta[axis] < 0 ? 0 : limit;
      fraction = Math.min(fraction, (boundary - point[axis]) / delta[axis]);
    });
  });
  return before.map((point, index) => alongRoof(point, roofVector(point, after[index]), clamp(fraction, 0, 1)));
}

const roofCentre = frame => frame.fromLocal([frame.width / 2, frame.height / 2]);

const roofConfigPoints = (corners, scene) => corners.slice(0, 3)
  .map(([x, y]) => [clamp(x / scene.width, 0, 1), clamp(y / scene.height, 0, 1)]);

function rotateRoof(section, frame, scene, angle) {
  const centre = roofCentre(frame);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const corners = frame.points.map(point => {
    const [x, y] = roofVector(centre, point);
    return [centre[0] + x * cos - y * sin, centre[1] + x * sin + y * cos];
  });
  const [left, top, right, bottom] = roofBounds(corners);
  if (left < -1e-6 || top < -1e-6 || right > scene.width + 1e-6 || bottom > scene.height + 1e-6) return null;
  return { ...section, points: roofConfigPoints(corners, scene) };
}

function changeRoofGeometry(section, frame, scene, handle, delta) {
  if (handle === 'ridge') {
    const axis = frame.ridgeAlongFirst ? frame.v : frame.u;
    const span = frame.ridgeAlongFirst ? frame.height : frame.width;
    return { ...section, ridge_position: clamp((Number(section.ridge_position) || .5) + dot(delta, axis) / span, .1, .9) };
  }
  let corners;
  if (handle === 'move') corners = frame.points.map(point => alongRoof(point, delta, 1));
  else {
    const corner = Number(handle);
    const xHigh = corner === 1 || corner === 2;
    const yHigh = corner >= 2;
    const [changeX, changeY] = [dot(delta, frame.u), dot(delta, frame.v)];
    const x0 = xHigh ? 0 : Math.min(changeX, frame.width - 8);
    const y0 = yHigh ? 0 : Math.min(changeY, frame.height - 8);
    const x1 = xHigh ? Math.max(frame.width + changeX, 8) : frame.width;
    const y1 = yHigh ? Math.max(frame.height + changeY, 8) : frame.height;
    corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(frame.fromLocal);
  }
  return { ...section, points: roofConfigPoints(constrainRoofDrag(frame.points, corners, scene), scene) };
}

function roofHeight(sections, point) {
  let height = 0;
  for (const section of sections) {
    const relative = roofVector(section.origin, point);
    const x = dot(relative, section.u), y = dot(relative, section.v);
    if (x < 0 || y < 0 || x > section.width || y > section.height) continue;
    height = Math.max(height, Math.min(...section.faces.map(face => face.heightAt(point))));
  }
  return height;
}

function roofShadowHull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = ordered => {
    const hull = [];
    for (const point of ordered) {
      while (hull.length >= 2) {
        const a = roofVector(hull.at(-2), hull.at(-1));
        const b = roofVector(hull.at(-1), point);
        if (a[0] * b[1] - a[1] * b[0] > 1e-7) break;
        hull.pop();
      }
      hull.push(point);
    }
    return hull.slice(0, -1);
  };
  return half(sorted).concat(half(sorted.reverse()));
}

function castRoofShadow(caster, face, away, rise) {
  const rate = rise + dot(face.gradient, away);
  if (rate <= .005) return '';
  return caster.map(([rim, bottom, top]) => {
    const projected = [];
    const add = (point, z) => {
      const distance = (z - face.heightAt(point)) / rate;
      if (distance >= -1e-7) projected.push(alongRoof(point, away, Math.min(2400, Math.max(0, distance))));
    };
    for (const z of [bottom, top]) {
      const aboveRoof = cutRoofPolygon(rim, point => z - face.heightAt(point));
      aboveRoof.forEach(point => add(point, z));
    }
    for (const point of rim) {
      const z = face.heightAt(point);
      if (z > bottom && z < top) add(point, z);
    }
    const hull = roofShadowHull(projected);
    return hull.length < 3 ? '' : '<polygon points="' + roofPoints(hull) + '"/>';
  }).join('');
}

function roofCasters(objects, config, scene, sections) {
  const scale = scene.width / Math.max(1, Number(config.width_m) || 20);
  return objects.map(object => {
    const centre = roofPoint([object.x / 100, object.y / 100], scene);
    const base = roofHeight(sections, centre);
    const top = base + Math.max(0, Number(object.height_m) || 0) * scale;
    const diameter = Math.max(.05, Number(object.diameter_m) || .15);
    const corners = object.kind === 'chimney' ? [[-1, -1], [1, -1], [1, 1], [-1, 1]]
      : Array.from({ length: 8 }, (_, index) => [Math.cos(index * Math.PI / 4), Math.sin(index * Math.PI / 4)]);
    const rim = width => corners.map(offset => alongRoof(centre, offset, width * scale / 2));
    const cap = object.kind === 'flue' ? Math.max(0, Number(object.cap_diameter_m) || 0) : 0;
    const capHeight = Math.max(0, Number(object.cap_height_m) || 0) * scale;
    if (!cap) return [[rim(diameter), base, top]];
    const capBase = Math.max(base, top - capHeight);
    return [[rim(diameter), base, capBase], [rim(cap), capBase, top]];
  });
}

function shadowMarkup(object, config, sun, height) {
  if (!Number.isFinite(sun?.elevation) || !Number.isFinite(sun?.azimuth) || sun.elevation <= 0) return '';
  const scale = 1000 / Math.max(1, Number(config.width_m) || 20);
  const direction = radians(sun.azimuth + northAngle(config));
  const offset = z => Math.min(2400, scale * z / Math.tan(radians(sun.elevation)));
  const x = object.x * 10;
  const y = object.y * height / 100;
  const point = distance => [x - Math.sin(direction) * distance, y + Math.cos(direction) * distance];
  const total = Math.max(0, Number(object.height_m) || 0);
  const shaft = Math.max(0.05, Number(object.diameter_m) || 0.15);
  const cap = object.kind === 'flue' ? Math.max(0, Number(object.cap_diameter_m) || 0) : 0;
  const capStart = cap ? Math.max(0, total - (Number(object.cap_height_m) || 0)) : total;

  if (object.kind === 'chimney') {
    const radius = shaft * scale / 2;
    const [endX, endY] = point(offset(total));
    const corners = [[-radius, -radius], [radius, -radius], [radius, radius], [-radius, radius]];
    const base = corners.map(([dx, dy]) => [x + dx, y + dy]);
    const tip = corners.map(([dx, dy]) => [endX + dx, endY + dy]);
    const polygon = points => `<polygon points="${points.map(pair => pair.join(',')).join(' ')}"/>`;
    return polygon(base) + polygon(tip) +
      base.map((p, index) => {
        const next = (index + 1) % base.length;
        return polygon([p, base[next], tip[next], tip[index]]);
      }).join('');
  }
  const sweep = (from, to, width) =>
    `<path d="M ${point(offset(from)).join(' ')} L ${point(offset(to)).join(' ')}"
      fill="none" stroke="#10233c" stroke-width="${width * scale}" stroke-linecap="round"/>`;
  return sweep(0, capStart, shaft) + (cap ? sweep(capStart, total, cap) : '');
}

// Approximate solar position for the selected instant and installation coordinates.
function sunPosition(date, latitude, longitude) {
  if (!Number.isFinite(+date) || latitude == null || longitude == null) return null;
  const days = (+date - Date.UTC(2000, 0, 1, 12)) / 86400000;
  const anomaly = radians(357.529 + 0.98560028 * days);
  const longitudeSun = radians(280.459 + 0.98564736 * days) +
    radians(1.915) * Math.sin(anomaly) + radians(0.020) * Math.sin(2 * anomaly);
  const obliquity = radians(23.439 - 0.00000036 * days);
  const ascension = Math.atan2(Math.cos(obliquity) * Math.sin(longitudeSun), Math.cos(longitudeSun));
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(longitudeSun));
  const hour = radians((280.16 + 360.9856235 * days + Number(longitude)) % 360) - ascension;
  const lat = radians(latitude);
  return {
    azimuth: (degrees(Math.atan2(Math.sin(hour),
      Math.cos(hour) * Math.sin(lat) - Math.tan(declination) * Math.cos(lat))) + 180) % 360,
    elevation: degrees(Math.asin(clamp(Math.sin(lat) * Math.sin(declination) +
      Math.cos(lat) * Math.cos(declination) * Math.cos(hour), -1, 1))),
  };
}

const cloudHistoryCache = new WeakMap();
const cloudWeather = new Map(Object.entries({
  sunny: 0, partlycloudy: .35, cloudy: .8, fog: .92, rainy: .9, pouring: 1,
  lightning: .9, 'lightning-rainy': 1, snowy: .9, 'snowy-rainy': 1, hail: 1,
}));

function upperTypical(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * fraction) - 1];
}

function solarCloudHistory(hass, entities) {
  const { latitude, longitude, time_zone: zone } = hass?.config ?? {};
  if (!hass?.connection || !entities.length || ![latitude, longitude].every(Number.isFinite)) return null;
  let cache = cloudHistoryCache.get(hass.connection);
  if (!cache) cloudHistoryCache.set(hass.connection, cache = new Map());
  const key = JSON.stringify([latitude, longitude, zone, entities]);
  const now = Date.now();
  const previous = cache.get(key);
  if (previous?.expires > now) return previous.promise;
  const record = { expires: now + 60 * 60_000 };
  const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: zone || 'UTC', dateStyle: 'short' });
  const today = localDate.format(now);
  const angles = new Map();
  record.promise = Promise.resolve().then(() => hass.callWS({
    type: 'recorder/statistics_during_period',
    start_time: new Date(now - 7 * 86_400_000).toISOString(),
    end_time: new Date(now).toISOString(),
    statistic_ids: entities, period: '5minute', types: ['mean'], units: { power: 'W' },
  })).then(result => entities.map(id => (result[id] ?? []).flatMap(row => {
    if (!Number.isFinite(row.start) || !Number.isFinite(row.mean) || row.mean < 75) return [];
    if (!angles.has(row.start)) {
      const date = new Date(row.start + 150_000);
      const day = localDate.format(date);
      const sun = sunPosition(date, latitude, longitude);
      angles.set(row.start, day === today || !sun || sun.elevation < 10 ? null : { ...sun, day });
    }
    const angle = angles.get(row.start);
    return angle ? [{ ...angle, watts: row.mean }] : [];
  }))).catch(() => {
    record.expires = Date.now() + 5 * 60_000;
    return null;
  });
  cache.set(key, record);
  return record.promise;
}

function solarCloudRatios(history, entities, states, sun) {
  return (history ?? []).flatMap((samples, index) => {
    const watts = powerInWatts(states[entities[index]]);
    if (watts === null || watts < 15) return [];
    const daily = new Map();
    for (const sample of samples) {
      const azimuthDistance = Math.abs(((sample.azimuth - sun.azimuth + 540) % 360) - 180);
      if (Math.abs(sample.elevation - sun.elevation) > 4 || azimuthDistance > 6) continue;
      daily.set(sample.day, Math.max(sample.watts, daily.get(sample.day) ?? 0));
    }
    if (daily.size < 3) return [];
    return [clamp(watts / upperTypical(daily.values(), .8), 0, 1)];
  });
}

function flowPath(flow, objects, scene) {
  const from = objects.find(object => object.id === flow.from);
  const to = objects.find(object => object.id === flow.to);
  if (!from || !to) return '';
  const points = [];
  function append(point) {
    const previous = points.at(-1);
    if (previous?.x === point.x && previous?.y === point.y) return;
    points.push(point);
  }
  const route = [
    badgeLayout(from, scene),
    ...(flow.bends ?? []).map(bend => ({ x: bend.x * scene.width / 100, y: bend.y * scene.height / 100 })),
    badgeLayout(to, scene),
  ];
  for (const point of route) {
    const previous = points.at(-1);
    if (flow.orthogonal && previous && previous.x !== point.x && previous.y !== point.y) {
      append({ x: point.x, y: previous.y });
    }
    append(point);
  }
  if (points.length < 2) return '';
  const position = point => point.x.toFixed(3) + ' ' + point.y.toFixed(3);
  let path = 'M ' + position(points[0]);
  for (let index = 1; index < points.length - 1; index++) {
    const previous = points[index - 1];
    const corner = points[index];
    const next = points[index + 1];
    const inX = previous.x - corner.x;
    const inY = previous.y - corner.y;
    const outX = next.x - corner.x;
    const outY = next.y - corner.y;
    if (Math.abs(inX * outY - inY * outX) < .001) {
      path += ' L ' + position(corner);
      continue;
    }
    const incoming = Math.hypot(inX, inY);
    const outgoing = Math.hypot(outX, outY);
    const trim = Math.min(13, incoming / 2, outgoing / 2);
    const before = { x: corner.x + inX * trim / incoming, y: corner.y + inY * trim / incoming };
    const after = { x: corner.x + outX * trim / outgoing, y: corner.y + outY * trim / outgoing };
    path += ' L ' + position(before) + ' Q ' + position(corner) + ' ' + position(after);
  }
  return path + ' L ' + position(points.at(-1));
}

class SolarShadeFlowCard extends HTMLElement {
  static getConfigElement() { return document.createElement(cardType + '-editor'); }
  static getStubConfig() { return { ...defaults }; }
  getCardSize() { return 5; }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.animations = [];
    this.motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
    this.motionChanged = () => this.updateReadings();
  }

  connectedCallback() {
    this.motionPreference.addEventListener?.('change', this.motionChanged);
    this.paint();
  }

  disconnectedCallback() {
    this.motionPreference.removeEventListener?.('change', this.motionChanged);
    for (const animation of this.animations) animation?.cancel();
  }

  setConfig(config) {
    this.config = { ...defaults, ...config };
    this.paint();
  }

  set hass(hass) {
    this._hass = hass;
    this.updateReadings();
  }

  set previewSun(sun) {
    this._previewSun = sun;
    this.updateReadings();
  }

  set previewCloud(value) {
    this._previewCloud = value;
    this.updateCloudLighting(this._previewSun ?? this._hass?.states?.['sun.sun']?.attributes);
  }

  cloudEstimate(config, sun) {
    if (Number.isFinite(this._previewCloud)) return { cloud: this._previewCloud, source: 'Preview' };
    const now = Date.now();
    const states = this._hass?.states ?? {};
    const entities = [...new Set(config.solar_entities ?? this.config.objects
      .filter(object => object.kind === 'solar').map(object => object.entity).filter(Boolean))].sort();
    const request = solarCloudHistory(this._hass, entities);
    if (request !== this.cloudRequest) {
      this.cloudRequest = request;
      this.cloudHistory = null;
      this.cloudLive = null;
      request?.then(history => {
        if (request !== this.cloudRequest) return;
        this.cloudHistory = history;
        this.cloudLive = null;
        if (this.isConnected) this.updateCloudLighting(this._previewSun ?? this._hass?.states?.['sun.sun']?.attributes);
      });
    }
    const previous = this.cloudLive;
    if (previous?.config === config && now - previous.time < 5_000) return previous;
    const grid = powerInWatts(states[config.grid_entity]);
    const limit = powerInWatts(states[config.export_limit_entity]);
    const exportingNearLimit = grid !== null && limit > 0 && -grid >= limit * .95;
    const ratios = sun.elevation >= 10 && !exportingNearLimit
      ? solarCloudRatios(this.cloudHistory, entities, states, sun) : [];
    const enough = ratios.length >= Math.max(entities.length > 1 ? 2 : 1, Math.ceil(entities.length * .6));
    const weather = cloudWeather.get(states[config.weather_entity]?.state);
    const source = enough ? 'Solar history' : Number.isFinite(weather) ? 'Weather' : 'No estimate';
    const estimate = enough ? clamp((.88 - upperTypical(ratios, .75)) / .65, 0, 1) : weather ?? 0;
    const cloud = source === previous?.source
      ? previous.cloud + (estimate - previous.cloud) * (1 - Math.exp(-(now - previous.time) / 25_000))
      : estimate;
    return this.cloudLive = { cloud, source, time: now, config };
  }

  updateCloudLighting(sun) {
    const warm = this.shadowRoot.querySelector('#sunlight-tint');
    if (!warm) return;
    const config = this.config.cloud;
    const daylight = Math.round(clamp(((sun?.elevation ?? 0) - 3) / 10, 0, 1) * 20) / 20;
    const enabled = config?.enabled || Number.isFinite(this._previewCloud);
    const { cloud, source } = enabled && daylight
      ? this.cloudEstimate(config ?? {}, this._hass?.states?.['sun.sun']?.attributes ?? sun) : { cloud: 0, source: 'Off' };
    const amount = Math.round(clamp(cloud, 0, 1) * 20) / 20;
    const key = [source, amount, daylight, Boolean(enabled)].join('/');
    if (this.cloudPaintKey === key) return;
    this.cloudPaintKey = key;
    warm.setAttribute('opacity', (enabled && source !== 'No estimate' ? daylight * .09 * (1 - amount) : 0).toFixed(3));
    this.shadowRoot.querySelector('#cloud-tint').setAttribute('opacity', (daylight * .18 * amount).toFixed(3));
    this.shadowRoot.querySelector('#shadows').setAttribute('opacity', (.53 - .37 * amount).toFixed(3));
    this.shadowRoot.querySelector('#shadow-softness').setAttribute('stdDeviation', (1.2 + 2.6 * amount).toFixed(2));
    this.shadowRoot.querySelector('#roof-light').setAttribute('opacity', (daylight * (1 - .84 * amount)).toFixed(3));
    const status = this.shadowRoot.querySelector('.cloud-status');
    if (status) {
      status.hidden = source === 'Off';
      status.dataset.source = source;
      status.textContent = source === 'No estimate' ? 'Cloud estimate unavailable' : source + ' · ' + Math.round(amount * 100) + '% cloud estimate';
    }
  }

  paint() {
    if (!this.config || !this.isConnected) return;
    for (const animation of this.animations) animation?.cancel();
    const scene = sceneSize(this.config);
    const { width, height } = scene;
    const image = imageUrl(this.config.image);
    const interactive = !this.hasAttribute('data-editor-preview');
    this.shadowKey = '';
    this.cloudPaintKey = '';
    this.roofSections = roofSections(this.config, scene);
    this.roofFaces = visibleRoofFaces(this.roofSections);
    this.shadeObjects = this.config.objects.filter(object => shadeObject(object.kind));
    this.roofCasters = this.roofFaces.length ? roofCasters(this.shadeObjects, this.config, scene, this.roofSections) : [];
    this.openDetails = null;
    this.detailRows = '';
    const paths = this.config.flows.map(flow => flowPath(flow, this.config.objects, { width, height }));
    this.objectTitles = new Map(this.config.objects.map(object => [object.id, objectTitle(object)]));
    this.flowEndpoints = this.config.flows.map(flow => [this.objectTitles.get(flow.from), this.objectTitles.get(flow.to)]);
    this.shadowRoot.innerHTML = `<style>
      :host{display:block}
      ha-card{position:relative;display:block;overflow:hidden;border-radius:var(--ha-card-border-radius,14px);background:#15232a}
      svg{display:block;width:100%;height:auto;user-select:none}
      .north-indicator{position:absolute;inset-block-start:8px;inset-inline-end:8px;
        width:clamp(34px,8%,54px);pointer-events:none}
      .cloud-status{position:absolute;inset:auto auto 8px 8px;max-width:calc(100% - 16px);
        color:#eef6fa;background:#102128e8;border-radius:5px;padding:4px 7px;font:12px system-ui,sans-serif;pointer-events:none}
      .north-indicator text{font-size:10px;font-weight:700;fill:#eef6fa}
      text{font-family:system-ui,sans-serif;text-anchor:middle;pointer-events:none}
      .flow path{fill:none;stroke-linecap:round;stroke-linejoin:round}
      .flow-base{stroke:var(--flow-base-color);stroke-width:5;stroke-opacity:.3333}
      .flow[data-pattern="dotted"] .flow-base,.flow[data-pattern="dashed"] .flow-base{stroke-dasharray:var(--flow-dashes)}
      .flow-pulse{stroke:var(--flow-color);stroke-width:4;stroke-dasharray:var(--flow-dashes);opacity:0}
      .flow[data-active] .flow-pulse{opacity:.86}
      .flow[data-active][data-glow="dots"]:not([data-stationary]) .flow-pulse{
        filter:drop-shadow(0 0 2px var(--flow-color)) drop-shadow(0 0 4px var(--flow-color))}
      .flow[data-pattern="solid"][data-active] .flow-base{stroke:var(--flow-color);stroke-opacity:.86}
      .flow[data-pattern="solid"] .flow-pulse{stroke:white;stroke-width:2.5}
      .flow[data-stationary][data-pattern="solid"] .flow-pulse{display:none}
      .flow-glow{stroke:var(--flow-color);stroke-width:9;opacity:0}
      .flow-glow-wide{stroke-width:14}
      .flow[data-active] .flow-glow{opacity:.16}
      .flow[data-active] .flow-glow-wide{opacity:.07}
      .flow .flow-info-hit{stroke:transparent;stroke-width:24;vector-effect:non-scaling-stroke;pointer-events:stroke}
      .flow .flow-info-hit:focus-visible,.flow .flow-info-hit[aria-expanded="true"]{stroke:#e1f2fd44;outline:none}
      [data-flow-info],[data-entity-object],[data-bus-info]{cursor:pointer}
      [data-entity-object]:focus-visible,[data-bus-info]:focus-visible,[data-bus-info][aria-expanded="true"]{
        stroke:#fff;stroke-width:3;outline:none}
      .label{font-size:16px;fill:#eef6fa;font-weight:600}
      .reading{font-size:20px;fill:white;font-weight:700;font-variant-numeric:tabular-nums}
      .reading[data-multiple]{font-size:16px}
      .charge-hit{fill:transparent}
      .charge-outline{fill:none;stroke:#8de2b8;stroke-width:1.5}
      .charge-terminal,.charge-fill{fill:#8de2b8}
      .charge-meter[data-unavailable] .charge-outline{stroke-dasharray:2 2;opacity:.6}
      .charge-meter[data-unavailable] .charge-terminal{opacity:.6}
      .flow-details{position:absolute;z-index:1;box-sizing:border-box;width:min(17rem,calc(100% - 16px));
        max-height:calc(100% - 16px);overflow:auto;
        padding:8px 36px 8px 11px;border:1px solid #a8ddef;border-radius:8px;background:#112229;color:#eef6fa;
        font:14px system-ui,sans-serif;overflow-wrap:anywhere;box-shadow:0 2px 8px #0008}
      .flow-details p{margin:3px 0 0;font-variant-numeric:tabular-nums}
      .bus-details h4{margin:8px 0 3px;font:600 13px system-ui,sans-serif}
      .bus-details dl{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 8px;margin:0}
      .bus-details dd{margin:0;text-align:right;font-variant-numeric:tabular-nums}
      .flow-details button{position:absolute;inset-block-start:3px;inset-inline-end:3px;min-width:30px;min-height:30px;
        padding:0;border:0;border-radius:5px;background:transparent;color:inherit;font:20px system-ui,sans-serif;cursor:pointer}
      .flow-details button:focus-visible{outline:2px solid #a8ddef}
      @media(prefers-reduced-motion:reduce){.flow[data-pattern="solid"] .flow-pulse{display:none}}
    </style><ha-card><svg viewBox="0 0 ${width} ${height}" aria-label="Home energy flow diagram" role="${interactive ? 'group' : 'img'}">
      <defs>
        <pattern id="grid" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M30 0H0V30" fill="none" stroke="#a5bdc71f"/></pattern>
        <filter id="shade-blur" x="-20%" y="-20%" width="140%" height="140%" filterUnits="userSpaceOnUse"><feGaussianBlur id="shadow-softness" stdDeviation="1.2"/></filter>
        ${this.roofFaces.length ? `<mask id="unmapped-roof" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}">
          <rect width="${width}" height="${height}" fill="white"/>
          ${this.roofSections.map(section => `<polygon points="${roofPoints(section.points)}" fill="black"/>`).join('')}
        </mask>` : ''}
        ${this.roofFaces.map(face => `<clipPath id="${face.id}"><path d="${roofFacePath(face)}"/></clipPath>`).join('')}
      </defs>
      <rect width="100%" height="100%" fill="#182930"/><rect width="100%" height="100%" fill="url(#grid)"/>
      ${image ? `<image href="${escape(image)}" width="100%" height="100%" preserveAspectRatio="none"/>` : ''}
      <rect id="sunlight-tint" width="100%" height="100%" fill="#ffc677" opacity="0"/>
      <rect id="cloud-tint" width="100%" height="100%" fill="#506c87" opacity="0"/>
      <g id="night" opacity="0"><rect width="100%" height="100%" fill="#071627"/></g>
      <g id="roof-light" opacity="0" pointer-events="none"></g>
      ${this.config.objects.filter(object => object.kind === 'solar').map(object =>
        `<rect ${arrayRect(object, height)}
          fill="#264955aa" stroke="#a4cfdd" stroke-width="2"/>`).join('')}
      <g id="shadows" fill="#10233c" opacity=".53" filter="url(#shade-blur)"></g>
      ${paths.map((path, index) => flowMarkup(path, this.config.flows[index], index,
        interactive ? `Power flow between ${this.flowEndpoints[index].join(' and ')}` : '')).join('')}
      ${this.config.objects.map((object, index) => {
        const color = colors[object.kind] || colors.house;
        const position = `translate(${object.x * 10} ${object.y * height / 100})`;
        if (shadeObject(object.kind)) {
          const diameter = object.cap_diameter_m || object.diameter_m || 0.15;
          return `<circle transform="${position}" r="${Math.max(2, diameter * 500 / this.config.width_m)}" fill="${color}" stroke="#283039"/>`;
        }
        const badge = badgeLayout(object, { width, height });
        const entity = object.entity || object.secondary_entity;
        const charge = hasChargeMeter(object);
        const chargeAction = interactive && charge;
        const bus = object.kind === 'bus';
        const textX = charge ? -chargeMeterSpace / 2 : 0;
        return `<g transform="translate(${badge.x} ${badge.y})">
          <title>${escape(badge.title)}</title>
          <rect ${badgeRect(badge, 0, 0)} fill="#112229" stroke="${color}"
            ${interactive && bus ? `data-bus-info="${index}" role="button" tabindex="0" aria-expanded="false"
              aria-controls="flow-details" aria-label="${escape(`Show ${badge.title} inputs and outputs`)}"`
              : interactive && entity ? `data-entity-object="${index}" role="button" tabindex="0"
              aria-label="${escape(`Show ${badge.title} entity details`)}"` : ''}/>
          <text class="label">${badge.lines.map((line, row) =>
            `<tspan x="${textX}" y="${20 - badge.height / 2 + row * 17}">${escape(line)}</tspan>`).join('')}</text>
          <text class="reading" data-object="${index}" data-available-width="${badge.width - 20 + textX * 2}" x="${textX}" y="${badge.height / 2 - 8}">—</text>
          ${charge ? `<g class="charge-meter" transform="translate(${badge.width / 2 - chargeMeterSpace / 2} 0)"
            data-unavailable>
            <g pointer-events="none" aria-hidden="true">
              <rect class="charge-terminal" x="-3.5" y="-18" width="7" height="5" rx="1.5"/>
              <rect class="charge-outline" x="-8" y="-14" width="16" height="28" rx="3"/>
              <rect class="charge-fill" x="-6" y="12" width="12" height="0" rx="1"/>
            </g>
            ${chargeAction ? `<rect class="charge-hit" x="-14" y="-22" width="28" height="44" rx="4"
              data-entity-object="${index}" data-charge-details role="button" tabindex="0"
              aria-label="${escape(`Show ${badge.title} charge level history`)}"/>` : ''}
          </g>` : ''}</g>`;
      }).join('')}
      ${!this.config.objects.length ? '<text class="label" x="50%" y="50%">Add objects in the card editor</text>' : ''}
    </svg>${this.config.show_north ? `<svg class="north-indicator" viewBox="0 0 44 52" role="img" aria-label="North">
      <rect x="1" y="1" width="42" height="50" rx="11" fill="#102128" fill-opacity=".92" stroke="#8fa5b0"/>
      <g data-north-arrow transform="rotate(${northAngle(this.config)} 22 21)">
        <path d="M22 7 30 31 22 26 14 31Z" fill="#f7cd77"/>
      </g>
      <text x="22" y="44">N</text>
    </svg>` : ''}${interactive ? `<div class="flow-details" id="flow-details" hidden role="region" aria-labelledby="detail-title">
      <strong id="detail-title" data-flow-direction></strong><p data-flow-power></p>
      <div class="bus-details"></div>
      <button type="button" data-dismiss-flow aria-label="Close details">×</button>
    </div>` : ''}${this.config.cloud?.show_status ? '<output class="cloud-status" hidden></output>' : ''}</ha-card>`;
    const blur = this.shadowRoot.querySelector('#shade-blur');
    Object.entries({ x: -30, y: -30, width: width + 60, height: height + 60 })
      .forEach(([key, value]) => blur.setAttribute(key, value));
    this.flowTracks = [...this.shadowRoot.querySelectorAll('[data-flow-track]')];
    this.animations = this.config.flows.map((flow, index) => {
      const path = this.shadowRoot.querySelector(`[data-flow="${index}"]`);
      if (!path?.animate || flow.animate === false) return null;
      const period = flowPatterns[flowPattern(flow)].period;
      const animation = path.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -period }],
        { duration: 1000, iterations: Infinity });
      animation.pause();
      return animation;
    });
    if (interactive) {
      const scene = this.shadowRoot.querySelector('ha-card');
      scene.addEventListener('click', event => this.activateDetails(event));
      scene.addEventListener('keydown', event => this.activateDetails(event));
    }
    this.updateReadings();
  }

  activateDetails(event) {
    const keyboard = event.type === 'keydown';
    if (keyboard && event.key === 'Escape' && this.openDetails) {
      event.stopPropagation();
      this.closeDetails(true);
      return;
    }
    if (keyboard && event.key !== 'Enter' && event.key !== ' ') return;
    const hit = event.target.closest('[data-flow-info], [data-entity-object], [data-bus-info]');
    if (!hit) {
      if (!keyboard && this.openDetails && event.target.closest('[data-dismiss-flow]')) this.closeDetails(true);
      else if (!keyboard && !event.target.closest('.flow-details')) this.closeDetails();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (hit.hasAttribute('data-entity-object')) {
      this.closeDetails();
      const object = this.config.objects[hit.dataset.entityObject];
      const entityId = hit.hasAttribute('data-charge-details') ? object.secondary_entity : object.entity || object.secondary_entity;
      this.dispatchEvent(new CustomEvent('hass-more-info', {
        detail: { entityId }, bubbles: true, composed: true,
      }));
      return;
    }
    if (this.openDetails === hit) {
      this.closeDetails(keyboard);
      return;
    }
    this.closeDetails();
    this.openDetails = hit;
    hit.setAttribute('aria-expanded', 'true');
    const box = this.getBoundingClientRect();
    const target = hit.getBoundingClientRect();
    const x = (keyboard ? target.left + target.width / 2 : event.clientX) - box.left;
    const y = (keyboard ? target.top + target.height / 2 : event.clientY) - box.top;
    const details = this.shadowRoot.getElementById('flow-details');
    this.updateDetails();
    details.hidden = false;
    details.style.left = `${clamp(x - details.offsetWidth / 2, 8, Math.max(8, box.width - details.offsetWidth - 8))}px`;
    const above = y - details.offsetHeight - 10;
    details.style.top = `${clamp(above >= 8 ? above : y + 10, 8, Math.max(8, box.height - details.offsetHeight - 8))}px`;
    if (keyboard) details.querySelector('[data-dismiss-flow]').focus();
  }

  closeDetails(restoreFocus = false) {
    if (!this.openDetails) return;
    const previous = this.openDetails;
    previous.setAttribute('aria-expanded', 'false');
    this.shadowRoot.getElementById('flow-details').hidden = true;
    this.openDetails = null;
    if (restoreFocus) previous.focus();
  }

  updateDetails() {
    if (!this.openDetails) return;
    const { busInfo, flowInfo } = this.openDetails.dataset;
    let heading;
    let reading;
    let rows = '';
    if (busInfo !== undefined) {
      const object = this.config.objects[busInfo];
      const summary = this.busSummaries.get(object.id);
      const balance = Math.round((summary.input - summary.output) * 100) / 100;
      heading = objectTitle(object);
      reading = summary.hasReadings
        ? `${summary.unavailable.length ? 'Measured balance' : 'Balance'} (in − out) · ${balance > 0 ? '+' : ''}${formatPower(balance)}`
        : summary.unavailable.length ? 'Power readings unavailable' : 'No connected flows';
      const group = (label, entries, showEmpty = false) => {
        if (!entries.length) return showEmpty ? `<h4>${label}</h4>` : '';
        const readings = entries.map(({ label, value }) => `<dt>${escape(label)}</dt><dd>${escape(value)}</dd>`).join('');
        return `<h4>${label}</h4><dl>${readings}</dl>`;
      };
      rows = group(`Inputs · ${formatPower(summary.input)}`, summary.incoming, summary.hasReadings) +
        group(`Outputs · ${formatPower(summary.output)}`, summary.outgoing, summary.hasReadings) +
        group('Idle', summary.idle) + group('Missing readings', summary.unavailable);
    } else {
      const flow = this.config.flows[flowInfo];
      const watts = powerInWatts(this._hass?.states?.[flow.entity]);
      const [from, to] = this.flowEndpoints[flowInfo];
      heading = !watts ? `${from} ↔ ${to}` : flowReversed(flow, watts) ? `${to} → ${from}` : `${from} → ${to}`;
      reading = watts === null ? (flow.entity ? 'Power reading unavailable' : 'No power entity assigned')
        : watts === 0 ? '0 W · No power flow' : formatPower(watts);
    }
    const details = this.shadowRoot.getElementById('flow-details');
    const title = details.querySelector('[data-flow-direction]');
    const power = details.querySelector('[data-flow-power]');
    if (title.textContent !== heading) title.textContent = heading;
    if (power.textContent !== reading) power.textContent = reading;
    if (this.detailRows !== rows) {
      details.querySelector('.bus-details').innerHTML = rows;
      this.detailRows = rows;
    }
  }

  updateReadings() {
    if (!this.config || !this.shadowRoot.querySelector('svg')) return;
    const states = this._hass?.states ?? {};
    const sun = this._previewSun ?? states['sun.sun']?.attributes;
    const key = `${sun?.azimuth}/${sun?.elevation}`;
    if (this.shadowKey !== key) {
      this.shadowKey = key;
      const { height } = sceneSize(this.config);
      this.updateRoofShadows(sun, height);
      this.shadowRoot.querySelector('#night').setAttribute('opacity',
        Number.isFinite(sun?.elevation) ? clamp((4 - sun.elevation) / 20, 0, .5) : 0);
    }
    this.updateCloudLighting(sun);
    this.busSummaries = new Map();
    this.shadowRoot.querySelectorAll('[data-object]').forEach(node => {
      const object = this.config.objects[node.dataset.object];
      if (object.kind === 'bus') {
        const summary = busPower(object.id, this.config.flows, states, this.objectTitles);
        this.busSummaries.set(object.id, summary);
        this.updateBadgeReading(node, busBadge(summary), Boolean(summary.unavailable.length && summary.hasReadings));
        return;
      }
      const state = states[object.entity];
      const extra = states[object.secondary_entity];
      const meter = node.parentElement.querySelector('.charge-meter');
      if (meter) {
        const charge = extra?.state?.trim() ? Number(extra.state) : NaN;
        const available = Number.isFinite(charge);
        meter.toggleAttribute('data-unavailable', !available);
        const fill = meter.querySelector('.charge-fill');
        const height = available ? chargeMeterFillHeight * clamp(charge, 0, 100) / 100 : 0;
        if (fill.getAttribute('height') !== String(height)) {
          fill.setAttribute('height', height);
          fill.setAttribute('y', 12 - height);
        }
      }
      const format = reading => this._hass?.formatEntityState?.(reading) ??
        `${reading.state} ${reading.attributes?.unit_of_measurement ?? ''}`.trim();
      const watts = powerInWatts(state);
      const primary = watts === null ? state && format(state) : formatBadgePower(object, watts);
      const capacity = solarCapacityWatts(object);
      const outputPercent = capacity !== null && watts !== null ? watts / capacity * 100 : null;
      const parts = [primary, extra && format(extra),
        Number.isFinite(outputPercent) ? `${labels.format(outputPercent)}%` : null].filter(Boolean);
      const reading = parts.join(' · ') || '—';
      this.updateBadgeReading(node, reading, parts.length > 1);
    });
    const minimum = minimumFlowWatts(this.config);
    const speed = flowSpeed(this.config);
    this.flowTracks.forEach(track => {
      const index = Number(track.dataset.flowTrack);
      const flow = this.config.flows[index];
      const watts = powerInWatts(states[flow.entity]);
      const active = watts !== null && watts !== 0 && Math.abs(watts) >= minimum;
      track.toggleAttribute('data-active', active);
      if (active) track.setAttribute('aria-label', formatPower(watts));
      else track.removeAttribute('aria-label');
      const animation = this.animations[index];
      if (!animation) return;
      if (!active || this.motionPreference.matches) {
        if (animation.playState !== 'paused') animation.pause();
        if (this.motionPreference.matches) animation.currentTime = 0;
        return;
      }
      const direction = flowReversed(flow, watts) ? 'reverse' : 'normal';
      if (animation.effect.getTiming().direction !== direction) {
        const phase = (animation.currentTime ?? 0) % 1000;
        animation.effect.updateTiming({ direction });
        animation.currentTime = 1000 - phase;
      }
      const rate = clamp(Math.abs(watts) / 900, 0.12, 8) * speed;
      if (animation.playbackRate !== rate) animation.updatePlaybackRate(rate);
      if (animation.playState !== 'running') animation.play();
    });
    this.updateDetails();
  }

  updateBadgeReading(node, reading, multiple) {
    if (node.textContent === reading && node.hasAttribute('data-multiple') === multiple) return;
    node.textContent = reading;
    node.toggleAttribute('data-multiple', multiple);
    const available = Number(node.dataset.availableWidth);
    if (measureText(reading, multiple ? 16 : 20, 700) > available) {
      node.setAttribute('textLength', available);
      node.setAttribute('lengthAdjust', 'spacingAndGlyphs');
    } else {
      node.removeAttribute('textLength');
      node.removeAttribute('lengthAdjust');
    }
  }

  updateRoofShadows(sun, height) {
    const shadows = this.shadowRoot.querySelector('#shadows');
    const illumination = this.shadowRoot.querySelector('#roof-light');
    const flat = this.shadeObjects.map(object => shadowMarkup(object, this.config, sun, height)).join('');
    if (!flat || !this.roofFaces.length) shadows.innerHTML = flat;
    if (!this.roofFaces.length || !(sun?.elevation > 0) || !Number.isFinite(sun.azimuth)) {
      illumination.innerHTML = '';
      return;
    }
    const direction = radians(sun.azimuth + northAngle(this.config));
    const elevation = radians(sun.elevation);
    const away = [-Math.sin(direction), Math.cos(direction)];
    const rise = Math.tan(elevation);
    shadows.innerHTML = `<g mask="url(#unmapped-roof)">${flat}</g>` + this.roofFaces.map(face =>
      `<g clip-path="url(#${face.id})">${this.roofCasters.map(caster => castRoofShadow(caster, face, away, rise)).join('')}</g>`
    ).join('');
    illumination.innerHTML = this.roofFaces.map(face => {
      const light = (Math.sin(elevation) + Math.cos(elevation) * dot(face.gradient, away)) / Math.hypot(1, ...face.gradient);
      const difference = Math.max(0, light) - Math.sin(elevation);
      const tint = difference > 0 ? '#ffda9f' : '#172d48';
      const opacity = clamp(Math.abs(difference) * .46, 0, .25);
      return `<path d="${roofFacePath(face)}" fill="${tint}" opacity="${opacity.toFixed(3)}"/>`;
    }).join('');
  }
}

const option = (value, title, selected) =>
  `<option value="${escape(value)}"${value === selected ? ' selected' : ''}>${escape(title)}</option>`;
const input = (label, name, value, type = 'text', extra = '') =>
  `<label>${escape(label)}<input data-key="${name}" type="${type}" value="${escape(value)}" ${extra}></label>`;
const numberInUnit = (metres, factor) => Number((metres / factor).toFixed(4));

function matchesEntityField(key, attributes, kind, filtered) {
  const { device_class: deviceClass, unit_of_measurement: unit, friendly_name: name } = attributes ?? {};
  const hasPowerUnit = powerUnits.has(unit);
  if (kind === 'flow') return hasPowerUnit;
  if (!/^(sensor|number|input_number)\./.test(key)) return false;
  if (!filtered) return true;
  if (kind === 'power') return deviceClass === 'power' || hasPowerUnit;
  return deviceClass === 'battery' ||
    (unit === '%' && !deviceClass && /(?:^|[^a-z0-9])(?:battery|charge|soc|powerwall)(?:$|[^a-z0-9])/i.test(key + ' ' + (name ?? '')));
}

function entityChoices(states, kind, current, search = '', filtered = true) {
  const tokens = search.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const title = key => {
    const name = states[key]?.attributes?.friendly_name;
    return name && name !== key ? name + ' · ' + key : key;
  };
  const matches = Object.keys(states).filter(key => {
    const allowed = matchesEntityField(key, states[key]?.attributes, kind, filtered);
    if (!allowed || key === current) return false;
    const label = title(key).toLocaleLowerCase();
    return tokens.every(token => label.includes(token));
  }).map(key => ({ key, label: title(key) })).sort((a, b) => a.label.localeCompare(b.label));
  const visible = matches.slice(0, entityPageSize);
  const options = option('', 'Choose an entity', current || '') +
    (current ? option(current, title(current), current) : '') +
    visible.map(item => option(item.key, item.label, current)).join('');
  let status = '';
  if (matches.length > entityPageSize) {
    status = `Showing ${entityPageSize} of ${matches.length} results. Type to narrow the list.`;
  } else if (!matches.length) {
    status = current ? 'No other readings match.' : 'No readings match.';
    if (filtered && kind !== 'flow') status += ' Clear the filter to see other readings.';
  }
  return { options, status };
}

class SolarShadeFlowEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.active = null;
    this.draft = null;
    this.calibration = null;
    this.roofEditing = false;
    this.roofIndex = 0;
    this.roofDraft = null;
    this.roofMessage = '';
    this.unfilteredEntities = new Set();
    this.scaleStatus = '';
    this.photoStatus = '';
    this.previewDate = '';
    this.previewTime = '12:00';
    this.previewCloud = null;
  }

  setConfig(config) {
    this.config = {
      ...defaults,
      ...structuredClone(config),
      roof_sections: Array.isArray(config.roof_sections) ? structuredClone(config.roof_sections) : [],
      scale_calibrated: config.scale_calibrated ?? (Number.isFinite(Number(config.width_m)) && Number(config.width_m) > 0),
    };
    const scene = sceneSize(this.config);
    for (const section of this.config.roof_sections) {
      if (section?.kind === 'gable' && !section.auto_ridge && section.ridge !== 'first' && section.ridge !== 'across') {
        section.ridge = roofRidgeDirection(section, roofFrame(section, scene));
      }
    }
    this.render();
  }

  set hass(hass) {
    const firstStates = !this._hass?.states && hass?.states;
    const previousUnits = this.usesImperialLengths();
    this._hass = hass;
    if (this.config && (firstStates || previousUnits !== this.usesImperialLengths())) {
      if (previousUnits !== this.usesImperialLengths()) this.scaleStatus = '';
      this.render();
      return;
    }
    const preview = this.shadowRoot.querySelector(cardType);
    if (preview) preview.hass = hass;
  }

  usesImperialLengths() {
    const preference = this.config?.length_units;
    if (preference === 'imperial' || preference === 'metric') return preference === 'imperial';
    return this._hass?.config?.unit_system?.length === 'mi';
  }

  render() {
    if (!this.config) return;
    const { config } = this;
    const { width, height } = sceneSize(config);
    const activeObject = config.objects.find(object => object.id === this.active);
    const activeFlow = config.flows.find(flow => flow.id === this.active);
    const active = activeObject ?? activeFlow;
    const nodes = config.objects.filter(object => !shadeObject(object.kind));
    const photo = imageUrl(config.image);
    const photoName = config.image_name ||
      (photo && !photo.startsWith('data:') && new URL(photo).pathname.split('/').at(-1)) || 'roof-photo';
    const calibration = this.calibration;
    const pointCount = calibration?.points.length ?? 0;
    const scalePrompt = ['Click the first point on the photo.', 'Click the second point on the photo.',
      'Enter the real distance between the two points.'][pointCount];
    const roofPrompt = this.roofDraft && (this.roofMessage ||
      ['Click one corner of the roof section.', 'Click the diagonally opposite corner.'][this.roofDraft.points.length]);
    const draft = this.draft;
    const nodeOptions = (current, exclude = '') => nodes
      .filter(node => node.id !== exclude)
      .map(node => option(node.id, node.label || kinds[node.kind], current)).join('');
    const pickOrigin = nodes.find(node => node.id === draft?.from);
    const instruction = pickOrigin
      ? 'Choose where the flow from ' + (pickOrigin.label || kinds[pickOrigin.kind]) + ' goes.'
      : 'Choose where the flow starts.';
    const entity = (label, name, current, kind) => {
      const filterKey = active.id + '/' + name;
      const filtered = !this.unfilteredEntities.has(filterKey);
      const { options, status } = entityChoices(this._hass?.states ?? {}, kind, current, '', filtered);
      const filterLabel = kind === 'charge' ? 'Charge level only' : 'Power readings only';
      return `<div class="entity-choice" data-entity-kind="${kind}" data-entity-filter-key="${escape(filterKey)}">
        <label>${label}<input data-entity-search type="search" placeholder="Search by name or ID"
          aria-label="Search ${label.toLowerCase()}" autocomplete="off"></label>
        ${kind === 'flow' ? '' : `<label class="check"><input data-entity-filter type="checkbox"${filtered ? ' checked' : ''}>${filterLabel}</label>`}
        <select data-key="${name}" aria-label="${label}">${options}</select>
        <p class="hint" role="status" data-entity-results${status ? '' : ' hidden'}>${status}</p>
      </div>`;
    };
    const endpoint = (label, key) => `<label>${label}<select data-key="${key}">
      ${nodeOptions(activeFlow[key], activeFlow[key === 'from' ? 'to' : 'from'])}</select></label>`;
    const flowName = flow => 'Flow · ' + [flow.from, flow.to]
      .map(key => nodes.find(node => node.id === key)?.label ?? '?').join(' → ');
    const imperial = this.usesImperialLengths();
    const unit = imperial ? 'ft' : 'm';
    const factor = imperial ? feetInMetres : 1;
    const formatLength = metres => `${labels.format(metres / factor)} ${unit}`;
    const lengthInput = (label, key, metres, minimum, maximum, { small = false, disabled = false } = {}) => {
      const displayFactor = imperial && small ? inchesInMetres : factor;
      const displayUnit = imperial && small ? 'in' : unit;
      const min = numberInUnit(minimum, displayFactor);
      const max = numberInUnit(maximum, displayFactor);
      const value = disabled || metres == null ? '' : Math.min(max, numberInUnit(metres, displayFactor));
      return input(`${label} (${displayUnit})`, key, value, 'number',
        `min="${min}" max="${max}" step="any" data-length-factor="${displayFactor}"
        ${disabled ? 'disabled placeholder="Set image scale"' : ''}`);
    };
    const layoutInput = (label, key, minimum = 0) => {
      const extent = metresAcross(config, key);
      return lengthInput(label, key, activeObject[key] * extent / 100, minimum, extent,
        { disabled: !config.scale_calibrated });
    };
    const positionHint = config.scale_calibrated
      ? 'Left and top measure from the image edges to the centre of the object.'
      : `Set the image scale to edit positions and sizes in ${imperial ? 'feet' : 'metres'}. You can still drag objects on the image.`;
    const fields = activeObject ? `
      <div class="wide object-fields">
        ${input('Name', 'label', activeObject.label)}
        ${layoutInput('Left', 'x')}
        ${layoutInput('Top', 'y')}
      </div>
      <p class="wide hint">${positionHint}</p>
      ${shadeObject(activeObject.kind) ? `
        <div class="wide object-fields">
          ${lengthInput('Total height', 'height_m', activeObject.height_m, .05, 30)}
          ${lengthInput(activeObject.kind === 'chimney' ? 'Width' : 'Shaft diameter',
            'diameter_m', activeObject.diameter_m, .05, 30, { small: true })}
          ${activeObject.kind === 'flue' ? `
            ${lengthInput('Cap diameter', 'cap_diameter_m', activeObject.cap_diameter_m, 0, 30, { small: true })}
            ${lengthInput('Cap height', 'cap_height_m', activeObject.cap_height_m, 0, 30, { small: true })}` : ''}
        </div>` : `
        ${activeObject.kind === 'solar' ? `
          <div class="wide object-fields">
            ${layoutInput('Array width', 'size_x', .01)}
            ${layoutInput('Array height', 'size_y', .01)}
            ${input('Rated capacity (kW)', 'rated_dc_watts',
              solarCapacityWatts(activeObject) === null ? '' : solarCapacityWatts(activeObject) / 1000,
              'number', 'min="0" step="any" placeholder="Optional"')}
          </div>` : ''}
        ${activeObject.kind === 'bus' ? '<p class="wide hint">The badge shows outgoing power from connected flows.</p>' : `
        <div class="wide object-fields">
          ${entity('Reading entity', 'entity', activeObject.entity, 'power')}
          ${activeObject.kind === 'battery' ? entity('Charge level entity', 'secondary_entity', activeObject.secondary_entity, 'charge') : ''}
        </div>
        ${Object.hasOwn(powerDirections, activeObject.kind) ? `<label class="wide check">
          <input data-key="reverse_power" type="checkbox"${activeObject.reverse_power === true ? ' checked' : ''}>
          Positive power means ${powerDirections[activeObject.kind].negative.toLowerCase()}
        </label>` : ''}`}`}` : activeFlow ? `
      <div class="wide flow-fields">${endpoint('From', 'from')}${endpoint('To', 'to')}</div>
      <div class="wide">${entity('Power entity', 'entity', activeFlow.entity, 'flow')}</div>
      <div class="wide flow-fields">
        <label class="check"><input data-key="orthogonal" type="checkbox"${activeFlow.orthogonal ? ' checked' : ''}>Horizontal and vertical only</label>
        <label class="check"><input data-key="reverse" type="checkbox"${activeFlow.reverse ? ' checked' : ''}>Reverse positive direction</label>
      </div>
      <div class="wide flow-fields">
        ${input('Line colour', 'color', flowColor(activeFlow), 'color')}
        <label>Line pattern<select data-key="pattern">${Object.entries(flowPatterns)
          .map(([key, style]) => option(key, style.label, flowPattern(activeFlow))).join('')}</select></label>
        <label class="check"><input data-key="animate" type="checkbox"${activeFlow.animate === false ? '' : ' checked'}>Animate flow</label>
        <label>Glow<select data-key="glow">${Object.entries(flowGlowOptions)
          .map(([key, title]) => option(key, title, flowGlow(activeFlow))).join('')}</select></label>
        <button data-action="reset-flow-color"${activeFlow.color ? '' : ' disabled'}>Reset line colour</button>
      </div>
      <div class="wide flow-actions">
        <button data-action="bend">Add bend</button>
        <button data-action="unbend"${activeFlow.bends?.length ? '' : ' disabled'}>Remove last bend</button>
        <button data-action="delete">Remove flow</button>
      </div>` : '';
    const badgeControls = activeObject?.kind === 'solar' ? `<p class="wide hint">Drag the badge to place it on or beside the array.</p>
      <button class="wide" data-action="center-badge"${activeObject.badge_offset ? '' : ' disabled'}>Centre badge on array</button>` : '';
    const choices = [...config.objects.map(object => [object.id, object.label || kinds[object.kind]]),
      ...config.flows.map(flow => [flow.id, flowName(flow)])];

    this.shadowRoot.innerHTML = `<style>
      :host{display:block;color:var(--primary-text-color,#ecf5f6);font:14px system-ui,sans-serif;
        --editor-surface:var(--card-background-color,#1b3139);
        --editor-control-border:var(--divider-color,#47616b);
        --editor-control-border:color-mix(in srgb,currentColor 23%,var(--editor-surface))}
      .scene{position:relative}
      .handles{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
      .handles .canvas-hit{fill:transparent;pointer-events:all}
      .handles .measurement-hit{cursor:crosshair}
      .handles .measurement-line,.handles .measurement-point{fill:none;stroke:#f7cd77;stroke-width:3;vector-effect:non-scaling-stroke}
      .handles .measurement-point{fill:#183444}
      .handles .roof-outline{fill:#84e3f01a;pointer-events:all;cursor:move;touch-action:none}
      .handles .roof-selected{fill:#ffc96224}
      .handles .roof-footprint,.handles .roof-seam,.handles .roof-first-edge{
        fill:none;stroke:#84e3f0;stroke-width:2;vector-effect:non-scaling-stroke}
      .handles .roof-footprint[data-selected],.handles .roof-first-edge{stroke:#ffd484}
      .handles .roof-first-edge{stroke-width:4}
      .handles .roof-valley{stroke:#fff;stroke-dasharray:4 3}
      .handles .roof-corner,.handles .roof-ridge{touch-action:none}
      .handles .roof-handle-hit{fill:transparent;stroke:transparent;stroke-width:18;vector-effect:non-scaling-stroke;pointer-events:all}
      .handles .roof-handle-mark{pointer-events:none;stroke:#132433;stroke-width:2;vector-effect:non-scaling-stroke}
      .handles .roof-corner{fill:#ffd484;cursor:nwse-resize}
      .handles .roof-corner[data-roof-handle="1"],.handles .roof-corner[data-roof-handle="3"]{cursor:nesw-resize}
      .handles .roof-ridge{fill:#fff;cursor:ew-resize}
      .handles .roof-ridge[data-vertical]{cursor:ns-resize}
      .handles .roof-rotate{fill:#a5dff2;cursor:grab;touch-action:none}
      .handles .roof-rotate:active{cursor:grabbing}
      .handles .roof-rotate text{fill:#132433;font:700 18px system-ui;text-anchor:middle;pointer-events:none}
      .handles [data-roof-handle]:focus-visible{outline:none}
      .handles [data-roof-handle]:focus-visible .roof-handle-mark{stroke:white}
      .scene-prompt{position:absolute;inset-block-start:8px;inset-inline-start:8px;margin:0;
        color:#eef6fa;background:#102128ed;padding:5px 9px;border-radius:6px;pointer-events:none}
      .handles .flow-hit{pointer-events:stroke;cursor:pointer;fill:none;stroke:transparent;stroke-width:20;vector-effect:non-scaling-stroke}
      .handles .flow-hit:hover,.handles .flow-hit:focus-visible{stroke:#a8ddef45;outline:none}
      .handles .flow-highlight{fill:none;stroke:#f7cd77;stroke-width:3;stroke-linecap:round}
      .handles [data-handle]{touch-action:none;outline:none}
      .object-hit rect,.object-hit circle{pointer-events:all;cursor:grab;fill:transparent;stroke:transparent;stroke-width:2}
      .object-hit circle{stroke-width:16;vector-effect:non-scaling-stroke}
      .object-hit:hover rect,.object-hit:focus-visible rect{stroke:#c1dfef;stroke-dasharray:5 4}
      .object-hit:hover circle,.object-hit:focus-visible circle{fill:#c1dfef55}
      .object-hit[data-current] rect,.object-hit[data-origin] rect{stroke:#f7cd77}
      .object-hit[data-current] circle,.object-hit[data-origin] circle{fill:#f7cd7770}
      .handles[data-picking] .object-hit rect,.handles[data-picking] .object-hit circle{cursor:crosshair}
      .handles .bend-hit{pointer-events:auto;cursor:grab;fill:#f7cd77;stroke:#20333a;stroke-width:3}
      .handles .bend-hit:focus-visible{stroke:white}
      fieldset{min-width:0;padding:10px 12px 12px;border:1px solid var(--divider-color,#47616b);
        border-radius:9px;margin:13px 0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,10rem),1fr));gap:10px}
      legend{font-weight:700;padding:0 5px}
      label{display:grid;grid-template-columns:minmax(0,1fr);align-content:end;gap:4px;min-width:0;overflow-wrap:anywhere}
      label>input,label>select{width:100%;min-width:0}
      label>input:disabled{opacity:.6}
      .entity-choice{display:grid;gap:4px;min-width:0}
      .entity-choice>select{width:100%;min-width:0}
      .wide{grid-column:1/-1}
      .object-fields,.flow-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,10rem),1fr));gap:10px}
      .object-fields{align-items:start}
      .flow-fields .check{align-items:flex-start;align-self:start}
      .check{display:flex;align-items:center;align-self:center}
      .check>input{flex:none;width:auto}
      input,select,button,.download{box-sizing:border-box;min-height:34px;max-width:100%;color:inherit;font:inherit}
      :where(input:not([type="range"],[type="checkbox"],[type="file"]),select,button,.download){
        border:1px solid var(--editor-control-border);border-radius:6px;padding:5px 8px;
        background:var(--editor-surface);background:color-mix(in srgb,currentColor 5%,var(--editor-surface))}
      :is(button,.download){background:color-mix(in srgb,currentColor 9%,var(--editor-surface))}
      @media(hover:hover){
        :is(button:not(:disabled),.download):hover{background:color-mix(in srgb,currentColor 14%,var(--editor-surface))}
      }
      :is(input,select,button,.download):focus-visible{outline:2px solid var(--primary-color,#82d5f2);outline-offset:2px}
      fieldset>button{align-self:end;justify-self:start;white-space:normal}
      .download{display:inline-flex;align-items:center;text-decoration:none}
      input[type="checkbox"]{min-height:0}
      button{cursor:pointer}
      button:disabled{opacity:.5;cursor:default}
      .toolbar,.photo-actions,.flow-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
      .toolbar{margin:10px 0}
      .toolbar select{min-width:135px;flex:1}
      .toolbar .hint{flex-basis:100%}
      .hint{margin:0;color:var(--secondary-text-color,#c3d1d5);font-size:13px}
      .error{color:var(--error-color,#ff9c9e)}
      .shadow-preview{margin-block-start:0}
      .roof-toolbar{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;margin:0 0 12px}
      .roof-toolbar .hint{flex:1 1 10rem;min-width:0}
      .roof-toolbar button{margin-inline-start:auto}
      .roof-toolbar button[aria-expanded="true"]{background:color-mix(in srgb,currentColor 14%,var(--editor-surface))}
      .preview-options{display:flex;flex-wrap:wrap;align-items:end;gap:10px}
      .preview-date{flex:1 1 9rem}
      .preview-time{display:grid;gap:4px;min-width:0;flex:2 1 12rem}
      .preview-time-heading{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 8px}
      [data-preview-time]{font-variant-numeric:tabular-nums}
      .preview-options input{margin:0}
      .preview-options input[type="range"]{padding-inline:0}
    </style>
    <fieldset class="shadow-preview"><legend>Shadow preview</legend>
      <div class="wide preview-options">
        <label class="preview-date">Date<input data-control="date" type="date" value="${escape(this.previewDate)}"></label>
        <label class="preview-time">
          <span class="preview-time-heading">Time (local device)<span data-preview-time></span></span>
          <input data-control="time" type="range" min="0" max="1439" step="1" aria-label="Time of day">
        </label>
        <button data-action="live">Live sun</button>
      </div>
      <label class="wide">Cloudiness preview <span data-preview-cloud></span>
        <input data-control="cloud" type="range" min="0" max="100" step="5" value="${this.previewCloud === null ? 0 : this.previewCloud * 100}">
      </label>
      <p class="wide hint">Live shadows use Home Assistant’s Sun entity. The preview uses the Home Assistant location and your device’s time zone.</p>
    </fieldset>
    <div class="roof-toolbar">
      <p class="hint" id="roof-setup-hint">Model how sunlight and shadows fall on your roof.</p>
      <button type="button" data-action="roof-edit" aria-expanded="${this.roofEditing}" aria-describedby="roof-setup-hint">${this.roofEditing ? 'Finish roof setup' : 'Set up roof shape'}</button>
    </div>
    ${this.roofEditing ? this.roofControls() : ''}
    <div class="scene"><${cardType} data-editor-preview></${cardType}>
      <svg class="handles" viewBox="0 0 ${width} ${height}"${draft ? ' data-picking' : ''} aria-label="Select flows or move objects and bends"></svg>
      ${calibration ? `<p class="scene-prompt" role="status">${scalePrompt}</p>` : ''}
      ${roofPrompt ? `<p class="scene-prompt" role="status">${roofPrompt}</p>` : ''}
    </div>
    <div class="toolbar">
      <select data-control="kind" aria-label="Object type" aria-describedby="object-kind-help">${Object.entries(kinds).map(([kind, title]) => option(kind, title)).join('')}</select>
      <button data-action="object">Add object</button><button data-action="flow"${nodes.length < 2 || draft ? ' disabled' : ''}>Add flow</button>
      <p class="hint" id="object-kind-help" aria-live="polite">${kindDescriptions.solar}</p>
    </div>
    ${draft ? `<fieldset><legend>Connect a flow</legend>
      <p class="wide hint" role="status">${escape(instruction)} Click an object on the image or use the lists below.</p>
      <label>From<select data-flow-endpoint="from">${option('', 'Choose start', draft.from)}${nodeOptions(draft.from, draft.to)}</select></label>
      <label>To<select data-flow-endpoint="to">${option('', 'Choose destination', draft.to)}${nodeOptions(draft.to, draft.from)}</select></label>
      <button data-action="cancel-flow">Cancel</button>
    </fieldset>` : `<fieldset><legend>Selected item${activeObject ? ' · ' + kinds[activeObject.kind] : activeFlow ? ' · Flow' : ''}</legend>
      <label class="wide">Choose an object or flow<select data-control="selection">${option('', 'Choose an item', this.active || '')}
        ${choices.map(([key, title]) => option(key, title, this.active)).join('')}</select></label>
      ${fields}${badgeControls}${activeObject ? '<button data-action="delete">Remove object</button>' : ''}
    </fieldset>`}
    <fieldset><legend>Flow display</legend>
      ${input('Minimum flow power (W)', 'minimum_flow_w', minimumFlowWatts(config), 'number', 'min="0" step="any" required')}
      ${input('Animation speed (×)', 'flow_speed', flowSpeed(config), 'number',
        `min="${minFlowSpeed}" max="${maxFlowSpeed}" step="any" required`)}
      <p class="wide hint">Flows below this power are dimmed in either direction. Enter 0 to highlight any nonzero flow.</p>
      <p class="wide hint">Animation speed scales all moving flows. Use 1 for the default speed.</p>
    </fieldset>
    <fieldset><legend>Cloud response</legend>
      <label class="check wide"><input data-key="cloud-enabled" type="checkbox"${config.cloud?.enabled ? ' checked' : ''}>Adjust tint and shadow softness</label>
      <label>Fallback weather<select data-key="cloud-weather">
        ${option('', 'None', config.cloud?.weather_entity || '')}
        ${[...new Set([config.cloud?.weather_entity, ...Object.keys(this._hass?.states ?? {}).filter(id => id.startsWith('weather.'))])]
          .filter(Boolean).map(id => option(id, this._hass?.states?.[id]?.attributes?.friendly_name || id, config.cloud?.weather_entity)).join('')}
      </select></label>
      <p class="wide hint">Compares solar array power with recent output at a similar sun angle. Weather is used when solar readings are unreliable.</p>
    </fieldset>
    <fieldset><legend>Background image</legend>
      <div class="wide photo-actions">
        <input data-photo-input type="file" aria-label="Choose a roof photo" accept="${photoAccept}" hidden>
        <button data-action="upload"${this.photoBusy ? ' disabled' : ''}>Upload photo</button>
        ${photo ? `<a class="download" href="${escape(photo)}" download="${escape(photoName)}" target="_blank" rel="noopener">Download photo</a>` : ''}
      </div>
      <p class="wide hint${this.photoError ? ' error' : ''}" role="status">${escape(this.photoStatus || (photo ? photoName : 'Choose a JPEG, PNG or GIF.'))}</p>
      <div class="wide">${input('Image URL (optional)', 'image', config.image?.startsWith('data:') ? '' : config.image, 'text', this.photoBusy ? 'disabled' : '')}</div>
    </fieldset>
    <fieldset><legend>Background scale and orientation</legend>
      ${input('Image aspect ratio', 'aspect', Number(imageAspect(config).toFixed(3)), 'number', 'min=".5" max="5" step="any"')}
      ${lengthInput('Real width', 'width_m', config.scale_calibrated ? Number(config.width_m) : null, 1, 2000)}
      ${input('North direction (°)', 'north', northAngle(config), 'number', 'min="0" max="359" step="1"')}
      <label>Length units<select data-key="length_units">
        ${option('auto', 'Home Assistant default', config.length_units ?? 'auto')}
        ${option('metric', 'Metric (metres)', config.length_units)}
        ${option('imperial', 'Imperial (feet and inches)', config.length_units)}</select></label>
      <label class="check wide"><input data-key="show_north" type="checkbox"${config.show_north ? ' checked' : ''}>Show north indicator on the card</label>
      <p class="wide hint">${config.scale_calibrated
        ? `The image covers ${formatLength(config.width_m)} wide by ${formatLength(config.width_m / imageAspect(config))} high.`
        : 'Enter the real width or use two points to set the scale.'}
        Uploading a photo sets its aspect ratio.</p>
      <p class="wide hint">Measure north clockwise from the top of the photo. Use 0° for north at the top, or 90° for north at the right.</p>
      <div class="wide photo-actions">
        ${calibration ? `<button data-action="reset-scale">Redraw measurement</button>
          <button data-action="cancel-scale">Cancel</button>` :
          `<button data-action="measure-scale">Calibrate from two points</button>`}
      </div>
      ${pointCount === 2 ? `<label>Distance between points (${unit})
        <input data-scale-distance type="number" inputmode="decimal" min="${numberInUnit(.01, factor)}" step="any" required></label>
        <button data-action="apply-scale">Apply scale</button>` : ''}
      ${calibration || this.scaleStatus ? `<p class="wide hint" role="status" data-scale-status>${escape(this.scaleStatus || scalePrompt)}</p>` : ''}
    </fieldset>`;
    this.preview = this.shadowRoot.querySelector(cardType);
    this.preview.hass = this._hass;
    this.preview.setConfig(config);
    const [hours, minutes] = this.previewTime.split(':').map(Number);
    this.shadowRoot.querySelector('[data-control="time"]').value = hours * 60 + minutes;
    this.updatePreview();
    this.paintHandles();
    const svg = this.shadowRoot.querySelector('.handles');
    svg.addEventListener('pointerdown', event => this.startDrag(event));
    svg.addEventListener('pointermove', event => this.moveDrag(event));
    svg.addEventListener('pointerup', event => this.endDrag(event));
    svg.addEventListener('pointercancel', event => this.endDrag(event));
    svg.addEventListener('click', event => this.selectAt(event));
    svg.addEventListener('keydown', event => {
      if (this.roofEditing) {
        this.moveRoofWithKeys(event);
        return;
      }
      if (!this.draft && event.target.dataset.flowHit && ['Enter', ' '].includes(event.key)) {
        event.preventDefault();
        this.selectFlow(event.target.dataset.flowHit, true);
      } else this.moveWithKeys(event);
    });
    this.shadowRoot.querySelectorAll('button[data-action]').forEach(button =>
      button.addEventListener('click', () => this.act(button.dataset.action)));
    const kindSelect = this.shadowRoot.querySelector('[data-control="kind"]');
    const kindHelp = this.shadowRoot.querySelector('#object-kind-help');
    kindSelect.addEventListener('change', () => {
      kindHelp.textContent = kindDescriptions[kindSelect.value] ?? '';
    });
    this.shadowRoot.querySelectorAll('input[data-key],select[data-key]').forEach(field =>
      field.addEventListener('change', () => this.change(field, active)));
    this.shadowRoot.querySelectorAll('[data-roof-field]').forEach(field =>
      field.addEventListener('change', () => this.changeRoof(field)));
    this.shadowRoot.querySelectorAll('.entity-choice').forEach(container => {
      const search = container.querySelector('[data-entity-search]');
      const filter = container.querySelector('[data-entity-filter]');
      const select = container.querySelector('select');
      const results = container.querySelector('[data-entity-results]');
      const update = () => {
        const { options, status } = entityChoices(
          this._hass?.states ?? {}, container.dataset.entityKind, select.value, search.value, filter?.checked ?? true);
        select.innerHTML = options;
        results.textContent = status;
        results.hidden = !status;
      };
      search.addEventListener('input', update);
      filter?.addEventListener('change', () => {
        const key = container.dataset.entityFilterKey;
        if (filter.checked) this.unfilteredEntities.delete(key);
        else this.unfilteredEntities.add(key);
        update();
      });
    });
    this.shadowRoot.querySelector('[data-control="selection"]')?.addEventListener('change', event => {
      this.active = event.target.value || null;
      this.render();
    });
    this.shadowRoot.querySelectorAll('[data-flow-endpoint]').forEach(field =>
      field.addEventListener('change', () => this.pickEndpoint(field.dataset.flowEndpoint, field.value)));
    this.shadowRoot.querySelector('[data-scale-distance]')?.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.applyScale();
      }
    });
    this.shadowRoot.querySelector('[data-photo-input]').addEventListener('change', event => {
      const photo = event.target.files[0];
      if (photo) void this.uploadPhoto(photo);
    });
    this.shadowRoot.querySelector('[data-control="date"]').addEventListener('change', event => {
      this.previewDate = event.target.value;
      this.updatePreview();
    });
    this.shadowRoot.querySelector('[data-control="cloud"]').addEventListener('input', event => {
      this.previewCloud = Number(event.target.value) / 100;
      this.updatePreview();
    });
    this.shadowRoot.querySelector('[data-control="time"]').addEventListener('input', event => {
      const minute = Number(event.target.value);
      this.previewTime = [Math.floor(minute / 60), minute % 60].map(n => String(n).padStart(2, '0')).join(':');
      if (!this.previewDate) {
        const today = new Date();
        this.previewDate = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
          .map(n => String(n).padStart(2, '0')).join('-');
        this.shadowRoot.querySelector('[data-control="date"]').value = this.previewDate;
      }
      this.updatePreview();
    });
  }

  updatePreview() {
    const coordinate = this._hass?.config ?? {};
    this.shadowRoot.querySelector('[data-preview-time]').textContent = this.previewDate ? this.previewTime : 'Live';
    this.shadowRoot.querySelector('[data-preview-cloud]').textContent = this.previewCloud === null
      ? 'Live' : Math.round(this.previewCloud * 100) + '%';
    this.preview.previewCloud = this.previewCloud;
    this.preview.previewSun = this.previewDate ? sunPosition(
      new Date(`${this.previewDate}T${this.previewTime}`), coordinate.latitude, coordinate.longitude) : null;
  }

  async uploadPhoto(file) {
    if (this.photoBusy) return;
    if (!photoTypes.includes(file.type) || file.size > 10 * 1024 * 1024) {
      this.photoError = true;
      this.photoStatus = 'Choose a JPEG, PNG or GIF under 10 MB.';
      this.render();
      return;
    }
    this.photoBusy = true;
    this.photoError = false;
    this.photoStatus = 'Loading photo…';
    this.render();
    const previousImage = this.config.image;
    const localUrl = URL.createObjectURL(file);
    let changed = false;
    try {
      const photo = new Image();
      photo.src = localUrl;
      await photo.decode();
      let source;
      if (typeof this._hass?.fetchWithAuth === 'function') {
        const body = new FormData();
        body.append('file', file);
        const response = await this._hass.fetchWithAuth('/api/image/upload', { method: 'POST', body });
        if (!response.ok) throw Error(response.status === 413 ? 'The photo is too large.' : 'Home Assistant could not upload the photo.');
        const image = await response.json();
        if (!image.id) throw Error('Home Assistant did not return an image ID.');
        source = '/api/image/serve/' + encodeURIComponent(image.id) + '/original';
      } else {
        source = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(Error('The photo could not be read.'));
          reader.readAsDataURL(file);
        });
      }
      if (this.config.image === previousImage) {
        this.config.image = source;
        this.config.image_name = file.name;
        this.config.aspect = Math.round(clamp(photo.naturalWidth / photo.naturalHeight, .5, 5) * 1000) / 1000;
        this.calibration = null;
        this.scaleStatus = '';
        this.photoStatus = 'Background set to ' + file.name + '.';
        changed = true;
      } else this.photoStatus = '';
    } catch (error) {
      this.photoError = true;
      this.photoStatus = error.message || 'The photo could not be loaded.';
    } finally {
      URL.revokeObjectURL(localUrl);
      this.photoBusy = false;
      this.render();
    }
    if (changed) this.emit();
  }

  roofControls() {
    const sections = this.config.roof_sections;
    const current = sections[this.roofIndex];
    const ridge = current && roofRidgeDirection(current, roofFrame(current, sceneSize(this.config)));
    const draft = this.roofDraft;
    const imperial = this.usesImperialLengths();
    const factor = imperial ? feetInMetres : 1;
    return `<fieldset aria-label="Roof shape setup">
      <legend>Roof shape</legend>
      <p class="wide hint">Drag the section to move it, a corner to resize it, or the circular arrow to rotate it.
        Drag the white handle to move a gable ridge. Overlap gables to form a valley.</p>
      <button class="wide" data-action="${draft ? 'roof-cancel' : 'roof-new'}">${draft ? 'Cancel placement' : 'Add roof section'}</button>
      ${sections.length && !draft ? `<label class="wide">Roof section<select data-roof-field="selection">
        ${sections.map((section, index) => option(String(index),
          section.label || 'Roof section ' + (index + 1), String(this.roofIndex))).join('')}
      </select></label>` : ''}
      ${current && !draft ? `<label>Name<input data-roof-field="label" value="${escape(current.label || '')}"></label>
        <label>Shape<select data-roof-field="kind">
          ${Object.entries(roofShapes).map(([key, title]) => option(key, title, current.kind)).join('')}
        </select></label>
        ${current.kind !== 'flat' ? `<label>Pitch<select data-roof-field="pitch">
          ${option('15', 'Shallow (15°)', String(current.pitch))}
          ${option('30', 'Medium (30°)', String(current.pitch))}
          ${option('45', 'Steep (45°)', String(current.pitch))}
          ${option('custom', 'Custom pitch', [15, 30, 45].includes(current.pitch) ? '' : 'custom')}
        </select></label>` : ''}
        ${current.kind === 'gable' ? `<label class="check"><input type="checkbox" data-roof-field="auto_ridge"
          ${current.auto_ridge ? 'checked' : ''}>Auto-align ridge to longer side</label>
        <label>Ridge direction<select data-roof-field="ridge" ${current.auto_ridge ? 'disabled' : ''}>
          ${option('first', 'Along the highlighted edge', ridge)}
          ${option('across', 'Across the highlighted edge', ridge)}
        </select></label>
        <button data-action="roof-centre-ridge"${(current.ridge_position ?? .5) === .5 ? ' disabled' : ''}>Centre ridge</button>` : ''}
        ${current.kind === 'shed' ? `<label>High edge<select data-roof-field="high">
          ${['Highlighted edge', 'Opposite edge', 'Start of highlighted edge', 'End of highlighted edge']
            .map((title, index) => option(String(index), title, String(current.high ?? 0))).join('')}
        </select></label>` : ''}
        <details class="wide">
          <summary>Exact measurements</summary>
          <div class="object-fields">
            ${current.kind !== 'flat' ? `<label>Exact pitch (°)<input type="number" data-roof-field="pitch-exact"
              min="1" max="65" step="any" required value="${current.pitch}"></label>` : ''}
            <label>Eave height above lowest section (${imperial ? 'ft' : 'm'})
              <input type="number" data-roof-field="eave_m" step="any" min="0" max="${30 / factor}"
                value="${numberInUnit(current.eave_m || 0, factor)}" required>
            </label>
          </div>
        </details>
        <button data-action="roof-remove">Remove selected section</button>` : ''}
    </fieldset>`;
  }

  actOnRoof(action) {
    const sections = this.config.roof_sections;
    let changed = false;
    this.roofMessage = '';
    if (action === 'roof-edit') {
      this.roofEditing = !this.roofEditing;
      this.roofDraft = null;
      this.calibration = null;
      this.draft = null;
    } else if (action === 'roof-cancel') this.roofDraft = null;
    else if (action === 'roof-centre-ridge') {
      sections[this.roofIndex].ridge_position = .5;
      changed = true;
    }
    else if (action === 'roof-remove') {
      sections.splice(this.roofIndex, 1);
      this.roofIndex = Math.max(0, Math.min(this.roofIndex, sections.length - 1));
      changed = true;
    } else if (action === 'roof-new') this.roofDraft = { points: [] };
    this.render();
    if (this.roofDraft) this.shadowRoot.querySelector('.scene').scrollIntoView({ block: 'center' });
    if (changed) this.emit();
  }

  changeRoof(field) {
    if (!field.reportValidity()) return;
    const key = field.dataset.roofField;
    if (key === 'selection') {
      this.roofIndex = Number(field.value);
      this.render();
      return;
    }
    if (key === 'pitch' && field.value === 'custom') {
      const exact = this.shadowRoot.querySelector('[data-roof-field="pitch-exact"]');
      exact.closest('details').open = true;
      exact.focus();
      return;
    }
    const section = this.config.roof_sections[this.roofIndex];
    if (!section) return;
    if (key === 'pitch' || key === 'pitch-exact') section.pitch = Number(field.value);
    else if (key === 'high') section.high = Number(field.value);
    else if (key === 'eave_m') section.eave_m = Number(field.value) * (this.usesImperialLengths() ? feetInMetres : 1);
    else if (key === 'auto_ridge') {
      section.ridge = roofRidgeDirection(section, roofFrame(section, sceneSize(this.config)));
      section.auto_ridge = field.checked;
    }
    else section[key] = field.value;
    if (key === 'kind' && section.kind === 'gable' && !section.auto_ridge) {
      section.ridge = roofRidgeDirection(section, roofFrame(section, sceneSize(this.config)));
    }
    this.render();
    this.emit();
  }

  pickRoofPoint(event) {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;
    const draft = this.roofDraft;
    const point = [clamp((event.clientX - left) / width, 0, 1), clamp((event.clientY - top) / height, 0, 1)];
    const scene = sceneSize(this.config);
    if (!draft.points.length) {
      draft.points.push(point);
      this.roofMessage = '';
      this.render();
      return;
    }
    const [a, b] = draft.points[0];
    const [x, y] = point;
    const leftX = Math.min(a, x), topY = Math.min(b, y), rightX = Math.max(a, x), bottomY = Math.max(b, y);
    const points = [[leftX, topY], [rightX, topY], [rightX, bottomY]];
    const sections = this.config.roof_sections;
    const section = { kind: 'gable', pitch: 30, auto_ridge: true, points };
    const frame = roofFrame(section, scene);
    if (!frame) {
      this.roofMessage = 'Choose a corner farther from the first point.';
      this.render();
      return;
    }
    section.ridge = roofRidgeDirection(section, frame);
    this.roofIndex = sections.length;
    sections.push(section);
    this.roofDraft = null;
    this.roofMessage = '';
    this.render();
    this.emit();
  }

  roofHandles(section, scene) {
    const handle = ([x, y], key, label, kind, vertical = false) => `<g class="${kind}" data-roof-handle="${key}"
      data-roof-section="${section.index}" ${vertical ? 'data-vertical' : ''} tabindex="0" role="button" aria-label="${label}">
      <circle class="roof-handle-hit" cx="${x}" cy="${y}" r="11"/>
      <circle class="roof-handle-mark" cx="${x}" cy="${y}" r="${key === 'rotate' ? 12 : 8}"/>
      ${key === 'rotate' ? `<text x="${x}" y="${y + 6}" aria-hidden="true">↻</text>` : ''}
    </g>`;
    const corners = section.points.map((point, index) =>
      handle(point, index, 'Resize roof section from corner ' + (index + 1), 'roof-corner')).join('');
    const { width, height, fromLocal } = section;
    const rotationPoint = [[width / 2, -30], [width / 2, height + 30], [-30, height / 2], [width + 30, height / 2]]
      .map(fromLocal).find(([x, y]) => x >= 16 && x <= scene.width - 16 && y >= 16 && y <= scene.height - 16)
      ?? fromLocal([width / 2, Math.min(30, height / 4)]);
    const rotation = handle(rotationPoint, 'rotate', 'Rotate roof section', 'roof-rotate');
    if (!section.ridge) return corners + rotation;
    const [start, end] = section.ridge;
    const axis = section.ridgeAlongFirst ? section.v : section.u;
    const midpoint = alongRoof(start, roofVector(start, end), .5);
    return corners + handle(midpoint, 'ridge', 'Move gable ridge', 'roof-ridge', Math.abs(axis[1]) > Math.abs(axis[0])) + rotation;
  }

  startRoofDrag(event) {
    const target = event.target.closest('[data-roof-handle]');
    if (!target || this.roofDraft || event.button !== 0) return;
    const index = Number(target.dataset.roofSection);
    const frame = this.preview.roofSections.find(section => section.index === index);
    if (!frame) return;
    this.roofIndex = index;
    this.roofDrag = { index, frame, handle: target.dataset.roofHandle, pointer: event.pointerId,
      section: this.config.roof_sections[index], client: [event.clientX, event.clientY], moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  moveRoofDrag(event) {
    const drag = this.roofDrag;
    const clientDelta = roofVector(drag.client, [event.clientX, event.clientY]);
    if (!drag.moved && Math.hypot(...clientDelta) < 3) return;
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const scene = sceneSize(this.config);
    const delta = [clientDelta[0] * scene.width / box.width, clientDelta[1] * scene.height / box.height];
    let next;
    if (drag.handle === 'rotate') {
      const [x, y] = roofCentre(drag.frame);
      const start = [(drag.client[0] - box.left) * scene.width / box.width - x,
        (drag.client[1] - box.top) * scene.height / box.height - y];
      const finish = alongRoof(start, delta, 1);
      const angle = Math.atan2(finish[1], finish[0]) - Math.atan2(start[1], start[0]);
      next = rotateRoof(drag.section, drag.frame, scene, angle);
    } else next = changeRoofGeometry(drag.section, drag.frame, scene, drag.handle, delta);
    if (!next) return;
    this.config.roof_sections[drag.index] = next;
    drag.moved = true;
    if (drag.animation) return;
    drag.animation = requestAnimationFrame(() => {
      drag.animation = null;
      this.preview.setConfig(this.config);
      this.paintHandles();
    });
  }

  finishRoofDrag(event) {
    const drag = this.roofDrag;
    this.roofDrag = null;
    if (drag.animation) cancelAnimationFrame(drag.animation);
    if (event.type === 'pointercancel') this.config.roof_sections[drag.index] = drag.section;
    this.render();
    if (drag.moved && event.type !== 'pointercancel') this.emit();
  }

  moveRoofWithKeys(event) {
    const target = event.target.closest('[data-roof-handle]');
    const delta = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[event.key];
    if (!target || !delta) return;
    const { roofHandle: handle, roofSection } = target.dataset;
    const index = Number(roofSection);
    const frame = this.preview.roofSections.find(section => section.index === index);
    if (!frame || (handle === 'rotate' && !delta[0])) return;
    event.preventDefault();
    const section = this.config.roof_sections[index];
    const scene = sceneSize(this.config);
    const next = handle === 'rotate' ? rotateRoof(section, frame, scene, radians(Math.sign(delta[0]) * 5))
      : changeRoofGeometry(section, frame, scene, handle, delta);
    if (!next) return;
    this.config.roof_sections[index] = next;
    this.render();
    this.shadowRoot.querySelector(`[data-roof-handle="${handle}"][data-roof-section="${index}"]`)?.focus();
    this.emit();
  }

  paintHandles() {
    const scene = sceneSize(this.config);
    const { width, height } = scene;
    const overlay = this.shadowRoot.querySelector('.handles');
    const background = `<rect class="canvas-hit${this.calibration || this.roofDraft ? ' measurement-hit' : ''}" width="${width}" height="${height}"/>`;
    if (this.calibration) {
      const points = this.calibration.points.map(point => [point.x * width, point.y * height]);
      const line = points.length === 2 ? `<path class="measurement-line" d="M ${points[0].join(' ')} L ${points[1].join(' ')}"/>` : '';
      overlay.innerHTML = background + line + points.map(([x, y]) =>
        `<circle class="measurement-point" cx="${x}" cy="${y}" r="7"/>`).join('');
      return;
    }
    if (this.roofEditing) {
      const sections = roofSections(this.config, scene);
      const faces = this.preview.roofFaces ?? visibleRoofFaces(sections);
      const selected = sections.find(section => section.index === this.roofIndex);
      const hit = section => this.roofDraft ? '' : `data-roof-handle="move" data-roof-section="${section}"`;
      const facesMarkup = faces.map(face => `<path class="roof-outline${face.section === this.roofIndex ? ' roof-selected' : ''}"
        d="${roofFacePath(face)}" ${hit(face.section)}/>`).join('');
      const seams = roofSeams(faces).map(seam => `<polyline class="roof-seam${seam.valley ? ' roof-valley' : ''}"
        points="${roofPoints(seam.points)}"/>`).join('');
      const outlines = sections.map(section => `<polygon class="roof-footprint"
        ${section === selected ? 'data-selected' : ''} points="${roofPoints(section.points)}"/>`).join('');
      const selectedEdge = selected ? `<polyline class="roof-first-edge" points="${roofPoints(selected.points.slice(0, 2))}"/>` : '';
      const handles = selected && !this.roofDraft ? this.roofHandles(selected, scene) : '';
      overlay.innerHTML = background + facesMarkup + seams + outlines + selectedEdge + handles +
        (this.roofDraft?.points ?? []).map(point => {
        const [x, y] = roofPoint(point, scene);
        return `<circle class="measurement-point" cx="${x}" cy="${y}" r="7"/>`;
      }).join('');
      return;
    }
    const { objects, flows } = this.config;
    const activeFlow = flows.find(flow => flow.id === this.active);
    const flowTargets = flows.map(flow => {
      const path = flowPath(flow, objects, scene);
      if (!path) return '';
      const active = flow === activeFlow;
      const labels = [flow.from, flow.to].map(key => {
        const object = objects.find(item => item.id === key);
        return object.label || kinds[object.kind];
      }).join(' to ');
      return (active ? `<path class="flow-highlight" d="${path}"/>` : '') +
        `<path class="flow-hit" data-flow-hit="${escape(flow.id)}" d="${path}" tabindex="0"
          role="button" aria-pressed="${active}" aria-label="Select flow from ${escape(labels)}"/>`;
    }).join('');
    const objectTarget = (object, badge = false) => {
      const x = object.x * 10;
      const y = object.y * height / 100;
      const active = object.id === this.active;
      const source = object.id === this.draft?.from;
      const caption = object.label || kinds[object.kind];
      let shape;
      if (shadeObject(object.kind)) {
        shape = `<circle cx="${x}" cy="${y}" r="${Math.max(5, (object.cap_diameter_m || object.diameter_m || .15) * 500 / this.config.width_m)}"/>`;
      } else if (object.kind === 'solar' && !badge) {
        shape = `<rect ${arrayRect(object, height)}/>`;
      } else shape = `<rect ${badgeRect(badgeLayout(object, scene))}/>`;
      const key = badge ? 'badge:' + object.id : object.id;
      const action = badge ? 'Move badge for' : 'Select or move';
      return `<g class="object-hit" data-handle="${escape(key)}" tabindex="0" role="button"
        aria-label="${action} ${escape(caption)}" aria-pressed="${active}"${active ? ' data-current' : ''}
        ${source ? 'data-origin' : ''}>${shape}</g>`;
    };
    const arrays = objects.filter(object => object.kind === 'solar');
    overlay.innerHTML = background + flowTargets + arrays.map(object => objectTarget(object)).join('') +
      objects.map(object => object.kind === 'solar' ? objectTarget(object, true) : objectTarget(object)).join('') +
      (activeFlow?.bends ?? []).map((bend, index) => `<circle class="bend-hit" data-handle="bend:${index}"
        cx="${bend.x * 10}" cy="${bend.y * height / 100}" r="9" tabindex="0" role="button"
        aria-label="Move bend ${index + 1}"/>`).join('');
  }

  selectAt(event) {
    if (this.roofEditing) {
      if (this.roofDraft) this.pickRoofPoint(event);
      return;
    }
    if (this.calibration) {
      this.pickScalePoint(event);
      return;
    }
    const object = event.target.closest('[data-handle]')?.dataset.handle;
    if (object) this.selectObject(object);
    else if (event.target.dataset.flowHit) {
      if (!this.draft) this.selectFlow(event.target.dataset.flowHit);
    } else if (this.active || this.draft) {
      this.active = null;
      this.draft = null;
      this.render();
    }
  }

  pickScalePoint(event) {
    const points = this.calibration.points;
    if (points.length === 2) return;
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    const point = {
      x: clamp((event.clientX - box.left) / box.width, 0, 1),
      y: clamp((event.clientY - box.top) / box.height, 0, 1),
    };
    if (points[0] && Math.hypot((point.x - points[0].x) * box.width, (point.y - points[0].y) * box.height) < 3) {
      this.scaleStatus = 'Choose a second point farther from the first.';
      this.render();
      return;
    }
    points.push(point);
    this.scaleStatus = '';
    this.render();
    this.shadowRoot.querySelector('[data-scale-distance]')?.focus();
  }

  applyScale() {
    if (this.calibration?.points.length !== 2) return;
    const field = this.shadowRoot.querySelector('[data-scale-distance]');
    if (!field.reportValidity()) return;
    const [first, second] = this.calibration.points;
    const fractionOfWidth = Math.hypot(second.x - first.x, (second.y - first.y) / imageAspect(this.config));
    const factor = this.usesImperialLengths() ? feetInMetres : 1;
    const unit = this.usesImperialLengths() ? 'ft' : 'm';
    const width = Number(field.value) * factor / fractionOfWidth;
    if (!Number.isFinite(width) || width < 1 || width > 2000) {
      this.shadowRoot.querySelector('[data-scale-status]').textContent =
        `The calculated full image width must be between ${labels.format(1 / factor)} and ${labels.format(2000 / factor)} ${unit}. Check the points and distance.`;
      return;
    }
    this.config.width_m = width;
    this.config.scale_calibrated = true;
    this.calibration = null;
    this.scaleStatus = `Scale set. The full image is ${labels.format(width / factor)} ${unit} wide.`;
    this.render();
    this.emit();
  }

  selectObject(key, focus = false) {
    if (key.startsWith('bend:')) return;
    if (this.draft) {
      this.pickEndpoint(this.draft.from ? 'to' : 'from', objectKey(key));
      return;
    }
    this.active = objectKey(key);
    this.render();
    if (focus) this.focusHandle(key);
  }

  pickEndpoint(key, value) {
    const draft = this.draft;
    if (!draft) return;
    const object = this.config.objects.find(node => node.id === value);
    const opposite = key === 'from' ? 'to' : 'from';
    if (value && (!object || shadeObject(object.kind) || draft[opposite] === value)) return;
    draft[key] = value;
    if (draft.from && draft.to) {
      const flow = { id: id(), ...draft, entity: '', bends: [] };
      this.config.flows.push(flow);
      this.active = flow.id;
      this.draft = null;
      this.render();
      this.emit();
    } else this.render();
  }

  selectFlow(key, focus = false) {
    if (!key || !this.config.flows.some(flow => flow.id === key)) return;
    this.active = key;
    this.render();
    if (focus) {
      [...this.shadowRoot.querySelectorAll('[data-flow-hit]')].find(path => path.dataset.flowHit === key)?.focus();
    }
  }

  pointFor(key) {
    if (key.startsWith('bend:')) {
      return this.config.flows.find(flow => flow.id === this.active)?.bends?.[Number(key.slice(5))];
    }
    const object = this.config.objects.find(item => item.id === objectKey(key));
    if (!object || !key.startsWith('badge:')) return object;
    const scene = sceneSize(this.config);
    const badge = badgeLayout(object, scene);
    return { x: badge.x * 100 / scene.width, y: badge.y * 100 / scene.height };
  }

  placePoint(key, point) {
    if (!key.startsWith('badge:')) {
      Object.assign(this.pointFor(key), point);
      return;
    }
    const object = this.pointFor(objectKey(key));
    object.badge_offset = { x: point.x - object.x, y: point.y - object.y };
  }

  startDrag(event) {
    if (this.roofEditing) {
      this.startRoofDrag(event);
      return;
    }
    const key = event.target.closest('[data-handle]')?.dataset.handle;
    const point = key && this.pointFor(key);
    if (!point || this.draft || event.button !== 0) return;
    this.drag = { key, pointer: event.pointerId, moved: false, clientX: event.clientX, clientY: event.clientY,
      x: point.x, y: point.y,
      badgeOffset: key.startsWith('badge:') ? this.pointFor(objectKey(key)).badge_offset : undefined };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  moveDrag(event) {
    if (this.roofDrag?.pointer === event.pointerId) {
      this.moveRoofDrag(event);
      return;
    }
    if (this.drag?.pointer !== event.pointerId) return;
    const drag = this.drag;
    const dx = event.clientX - drag.clientX;
    const dy = event.clientY - drag.clientY;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    const rect = event.currentTarget.getBoundingClientRect();
    this.placePoint(drag.key, {
      x: Math.round(clamp(drag.x + dx / rect.width * 100, 0, 100) * 10) / 10,
      y: Math.round(clamp(drag.y + dy / rect.height * 100, 0, 100) * 10) / 10,
    });
    drag.moved = true;
    this.preview.setConfig(this.config);
    this.paintHandles();
  }

  endDrag(event) {
    if (this.roofDrag?.pointer === event.pointerId) {
      this.finishRoofDrag(event);
      return;
    }
    if (this.drag?.pointer !== event.pointerId) return;
    const { key, moved, x, y, badgeOffset } = this.drag;
    this.drag = null;
    if (event.type === 'pointercancel') {
      if (moved && key.startsWith('badge:')) {
        const object = this.pointFor(objectKey(key));
        if (badgeOffset) object.badge_offset = badgeOffset;
        else delete object.badge_offset;
      } else if (moved) this.placePoint(key, { x, y });
      this.render();
      return;
    }
    if (!key.startsWith('bend:')) this.active = objectKey(key);
    this.render();
    if (moved) this.emit();
  }

  moveWithKeys(event) {
    const key = event.target.closest('[data-handle]')?.dataset.handle;
    if (!key) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!key.startsWith('bend:')) this.selectObject(key, true);
      return;
    }
    if (this.draft) return;
    const deltas = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const delta = deltas[event.key];
    const point = this.pointFor(key);
    if (!delta || !point) return;
    event.preventDefault();
    this.placePoint(key, {
      x: clamp(point.x + delta[0], 0, 100),
      y: clamp(point.y + delta[1], 0, 100),
    });
    this.render();
    this.focusHandle(key);
    this.emit();
  }

  focusHandle(key) {
    [...this.shadowRoot.querySelectorAll('[data-handle]')].find(node => node.dataset.handle === key)?.focus();
  }

  change(field, active) {
    if (field.disabled) return;
    if (!field.checkValidity()) {
      field.reportValidity();
      return;
    }
    const key = field.dataset.key;
    if (key === 'cloud-enabled' || key === 'cloud-weather') {
      const setting = key === 'cloud-enabled' ? { enabled: field.checked } : { weather_entity: field.value };
      this.config.cloud = { ...this.config.cloud, ...setting };
      this.render();
      this.emit();
      return;
    }
    if (key === 'rated_dc_watts' && active?.kind === 'solar') {
      const watts = Number(field.value) * 1000;
      if (Number.isFinite(watts) && watts > 0) active.rated_dc_watts = watts;
      else delete active.rated_dc_watts;
      this.render();
      this.emit();
      return;
    }
    const target = ['image', 'aspect', 'width_m', 'north', 'show_north', 'length_units', 'minimum_flow_w', 'flow_speed'].includes(key)
      ? this.config : active;
    if (!target || (field.type === 'number' && field.value === '')) return;
    if ((key === 'from' && field.value === target.to) || (key === 'to' && field.value === target.from)) {
      this.render();
      return;
    }
    target[key] = field.type === 'number' ? Number(field.value)
      : field.type === 'checkbox' ? field.checked : field.value;
    if (field.dataset.lengthFactor) target[key] *= Number(field.dataset.lengthFactor);
    if (layoutFields.has(key)) target[key] = Math.min(100, target[key] * 100 / metresAcross(this.config, key));
    if (key === 'width_m') target[key] = clamp(target[key], 1, 2000);
    if (key === 'width_m') this.config.scale_calibrated = true;
    if (key === 'image') {
      delete this.config.image_name;
      this.photoStatus = '';
      this.photoError = false;
      this.calibration = null;
    }
    if (['image', 'aspect', 'width_m', 'length_units'].includes(key)) this.scaleStatus = '';
    this.render();
    this.emit();
  }

  act(action) {
    const { config } = this;
    if (action.startsWith('roof-')) {
      this.actOnRoof(action);
      return;
    }
    const flow = config.flows.find(item => item.id === this.active);
    if (action === 'reset-flow-color' && flow) {
      delete flow.color;
      this.render();
      this.emit();
      return;
    }
    if (action === 'live') {
      this.previewDate = '';
      this.previewCloud = null;
      this.render();
      return;
    }
    if (action === 'upload') {
      this.shadowRoot.querySelector('[data-photo-input]').click();
      return;
    }
    if (action === 'measure-scale' || action === 'reset-scale') {
      this.roofEditing = false;
      this.roofDraft = null;
      this.calibration = { points: [] };
      this.scaleStatus = '';
      this.draft = null;
      this.render();
      this.shadowRoot.querySelector('.scene').scrollIntoView({ block: 'center' });
      return;
    }
    if (action === 'cancel-scale') {
      this.calibration = null;
      this.scaleStatus = '';
      this.render();
      return;
    }
    if (action === 'apply-scale') {
      this.applyScale();
      return;
    }
    if (action === 'cancel-flow') {
      this.draft = null;
      this.render();
      return;
    }
    if (action === 'object') {
      const kind = this.shadowRoot.querySelector('[data-control="kind"]').value;
      const object = {
        id: id(), kind, label: kinds[kind], x: 28 + (config.objects.length * 13) % 57,
        y: 32 + (config.objects.length * 11) % 53,
        ...(kind === 'solar' ? { size_x: 28, size_y: 17 } : {}),
        ...(shadeObject(kind) ? { height_m: 1.5, diameter_m: kind === 'flue' ? .15 : .65 } : {}),
        ...(kind === 'flue' ? { cap_diameter_m: .30, cap_height_m: .15 } : {}),
      };
      config.objects.push(object);
      this.active = object.id;
      this.draft = null;
    } else if (action === 'flow') {
      const endpoints = config.objects.filter(object => !shadeObject(object.kind));
      if (endpoints.length < 2) return;
      this.draft = { from: endpoints.find(object => object.id === this.active)?.id ?? '', to: '' };
      this.render();
      return;
    } else if (action === 'center-badge') {
      delete this.pointFor(this.active).badge_offset;
    } else if (action === 'delete') {
      config.objects = config.objects.filter(item => item.id !== this.active);
      config.flows = config.flows.filter(item =>
        item.id !== this.active && item.from !== this.active && item.to !== this.active);
      this.active = null;
    } else if (flow && action === 'bend') {
      const scene = sceneSize(config);
      const from = badgeLayout(config.objects.find(node => node.id === flow.from), scene);
      const to = badgeLayout(config.objects.find(node => node.id === flow.to), scene);
      const start = flow.bends?.at(-1) ?? { x: from.x * 100 / scene.width, y: from.y * 100 / scene.height };
      (flow.bends ??= []).push({ x: (start.x + to.x * 100 / scene.width) / 2, y: (start.y + to.y * 100 / scene.height) / 2 });
    } else if (flow && action === 'unbend') {
      flow.bends?.pop();
    }
    this.render();
    this.emit();
  }

  emit() {
    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config: structuredClone(this.config) }, bubbles: true, composed: true,
    }));
  }
}

customElements.define(cardType, SolarShadeFlowCard);
customElements.define(cardType + '-editor', SolarShadeFlowEditor);
window.customCards = window.customCards || [];
window.customCards.push({
  type: cardType,
  name: 'Solar Shade & Flow Card',
  description: 'Place your energy readings and live flows on a background, with optional roof shadows.',
  preview: false,
  documentationURL: 'https://github.com/jaymunro/solar-shade-flow-card',
});
