const SIZE = 960;
const RADIUS = 350;
const INNER_RADIUS = 54;
const LABEL_GAP = 12;
const TAU = 2 * Math.PI;
const RING_STOPS = [0, 0.18, 0.72, 0.88, 1];

const svg = d3.select('#sunburst')
  .attr('viewBox', `0 0 ${SIZE} ${SIZE}`)
  .attr('aria-label', 'Interactive sunburst chart of coffee flavours');
const chart = svg.append('g').attr('transform', `translate(${SIZE / 2},${SIZE / 2})`);
const layer = chart.append('g');
const center = chart.append('g')
  .attr('class', 'center-control')
  .attr('role', 'button')
  .attr('tabindex', 0)
  .attr('aria-label', 'Return to the complete flavour map')
  .style('cursor', 'pointer');
center.append('circle').attr('class', 'center-circle').attr('r', INNER_RADIUS - 5);
const centerTitle = center.append('text')
  .attr('class', 'center-title')
  .attr('text-anchor', 'middle')
  .attr('dy', '-.15em');
const centerSubtitle = center.append('text')
  .attr('class', 'center-subtitle')
  .attr('text-anchor', 'middle')
  .attr('dy', '1.8em');

const tooltip = d3.select('#tooltip');
const breadcrumb = d3.select('#breadcrumb');
const resetButton = d3.select('#reset-button');
const errorMessage = d3.select('#load-error');
const fallbackColor = d3.scaleOrdinal(d3.schemeTableau10);
const format = new Intl.NumberFormat();
let root;
let focus;

const nameOf = (node) => node.depth === 0 ? node.data.title || 'Coffee' : node.data.name;
const isNote = (node) => node.depth >= 3 && !Array.isArray(node.data.children);

function colorOf(node) {
  return node.data.color || (node.parent ? colorOf(node.parent) : fallbackColor(nameOf(node)));
}

function arcPath(node, x, y) {
  const start = Math.max(0, x(node.x0));
  const end = Math.min(TAU, x(node.x1));
  if (end <= start) return null;

  return d3.arc()
    .startAngle(start)
    .endAngle(end)
    .padAngle(Math.min((end - start) / 2, 0.004))
    .padRadius(RADIUS * 0.55)
    .innerRadius(Math.max(0, y(node.y0)))
    .outerRadius(Math.max(0, y(node.y1)))();
}

function labelTransform(node, x, y) {
  const angle = (x(node.x0) + x(node.x1)) / 2;
  const degrees = angle * 180 / Math.PI - 90;
  const flip = angle > Math.PI ? 180 : 0;
  const radius = isNote(node)
    ? y(node.y1) + LABEL_GAP
    : (y(node.y0) + y(node.y1)) / 2;
  return `rotate(${degrees}) translate(${radius},0) rotate(${flip})`;
}

function labelFits(node, x, y) {
  const angle = (x(node.x1) - x(node.x0)) *
    (isNote(node) ? y(node.y1) + LABEL_GAP : (y(node.y0) + y(node.y1)) / 2);
  if (isNote(node)) return angle > 10;

  const fontSize = node.depth >= 3 ? 8 : 10;
  const textLength = node.data.name.length * fontSize * 0.52 + 2;
  return angle >= fontSize + 2 && y(node.y1) - y(node.y0) >= textLength;
}

function updateCenter(node) {
  const name = node.depth === 0 ? 'Coffee' : node.data.name;
  centerTitle.text(name.length > 15 ? `${name.slice(0, 13)}…` : name);
  centerSubtitle.text(node.depth === 0 ? 'FLAVOUR MAP' : 'CLICK TO RESET');
  center.attr('aria-label', node.depth === 0
    ? 'Flavour map overview'
    : `Return to the complete flavour map from ${node.data.name}`);
}

function showTooltip(event, node) {
  const detail = node.children
    ? `${format.format(node.value)} tasting ${node.value === 1 ? 'note' : 'notes'}`
    : isNote(node) ? 'Individual tasting note' : 'Category without child entries';
  const bounds = document.querySelector('.chart-wrap').getBoundingClientRect();

  tooltip.html(`<strong>${node.data.name}</strong>${detail}`).attr('hidden', null)
    .style('left', `${Math.max(8, Math.min(event.clientX - bounds.left + 14, bounds.width - 230))}px`)
    .style('top', `${Math.max(8, event.clientY - bounds.top - 18)}px`);
}

function render(nextFocus, animate) {
  const previous = focus || nextFocus;
  focus = nextFocus;
  const x = d3.scaleLinear().domain([focus.x0, focus.x1]).range([0, TAU]);
  const y = d3.scaleSqrt().domain([focus.y0, 1]).range([INNER_RADIUS, RADIUS]);
  const duration = animate ? 650 : 0;
  const nodes = focus.descendants().filter((node) => node.depth > 0);

  breadcrumb.text(focus.ancestors().reverse().map(nameOf).join('  /  '));
  resetButton.property('disabled', focus.depth === 0);
  updateCenter(focus);

  const paths = layer.selectAll('path.sunburst-arc')
    .data(nodes, (node) => node.data.id);
  paths.exit().transition().duration(duration).style('opacity', 0).remove();

  const entered = paths.enter().append('path')
    .attr('class', 'sunburst-arc')
    .attr('fill', (node) => isNote(node)
      ? d3.interpolateRgb(colorOf(node), '#fff')(0.2)
      : colorOf(node))
    .attr('d', (node) => arcPath(node, x, y))
    .style('opacity', 0)
    .on('click', (event, node) => {
      event.stopPropagation();
      if (node.children) render(node, true);
    })
    .on('keydown', (event, node) => {
      if ((event.key === 'Enter' || event.key === ' ') && node.children) {
        event.preventDefault();
        render(node, true);
      }
    })
    .on('pointerenter pointermove', showTooltip)
    .on('pointerleave', () => tooltip.attr('hidden', ''));

  entered.append('title');
  entered.merge(paths)
    .attr('role', (node) => node.children ? 'button' : 'img')
    .attr('tabindex', (node) => node.children ? 0 : -1)
    .attr('aria-label', (node) =>
      `${node.data.name}, ${format.format(node.value)} ${node.value === 1 ? 'note' : 'notes'}`);

  entered.select('title').text((node) =>
    `${node.data.name} · ${format.format(node.value)} ${node.value === 1 ? 'note' : 'notes'}`);
  entered.transition().duration(duration).style('opacity', 1);
  paths.transition().duration(duration).style('opacity', 1).attrTween('d', (node) => {
    const start = d3.interpolateNumber(previous.x0, focus.x0);
    const end = d3.interpolateNumber(previous.x1, focus.x1);
    const inner = d3.interpolateNumber(previous.y0, focus.y0);
    return (t) => arcPath(node,
      d3.scaleLinear().domain([start(t), end(t)]).range([0, TAU]),
      d3.scaleSqrt().domain([inner(t), 1]).range([INNER_RADIUS, RADIUS]));
  });

  const labels = layer.selectAll('text.chart-label')
    .data(nodes, (node) => node.data.id);
  labels.exit().transition().duration(duration).style('opacity', 0).remove();

  const newLabels = labels.enter().append('text')
    .attr('class', 'chart-label')
    .attr('dy', '0.32em')
    .style('opacity', 0)
    .text((node) => node.data.name);
  newLabels.append('title').text((node) => node.data.name);

  const allLabels = newLabels.merge(labels)
    .attr('class', (node) => `chart-label ${isNote(node) ? 'leaf-label' : 'arc-label'}`)
    .attr('data-depth', (node) => node.depth)
    .attr('text-anchor', (node) => {
      if (!isNote(node)) return 'middle';
      return (x(node.x0) + x(node.x1)) / 2 > Math.PI ? 'end' : 'start';
    })
    .attr('fill', (node) => isNote(node) ? d3.color(colorOf(node)).darker(0.45) : null);

  allLabels.transition().duration(duration)
    .attr('transform', (node) => labelTransform(node, x, y))
    .style('opacity', (node) => labelFits(node, x, y) ? 1 : 0);
}

function prepareHierarchy(data) {
  if (!Array.isArray(data.categories) || !data.categories.length) {
    throw new Error('The dataset must contain a non-empty categories array.');
  }

  const hierarchy = d3.hierarchy(data, (node) => node.categories || node.children)
    .sum((node) => (node.categories && node.categories.length) ||
      (node.children && node.children.length) ? 0 : 1);
  d3.partition().size([TAU, 1])(hierarchy);

  hierarchy.each((node) => {
    const depth = Math.min(node.depth, RING_STOPS.length - 1);
    node.y0 = depth === 0 ? 0 : RING_STOPS[depth - 1];
    node.y1 = RING_STOPS[depth];
  });
  return hierarchy;
}

async function init() {
  try {
    root = prepareHierarchy(await d3.json('dataset.json'));
    render(root, false);
    resetButton.on('click', () => render(root, true));
    center.on('click', () => render(root, true))
      .on('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          render(root, true);
        }
      });
  } catch (error) {
    console.error('Unable to render the coffee flavour sunburst.', error);
    breadcrumb.text('The flavour map could not be loaded.');
    errorMessage
      .text('Could not load dataset.json. Open this page through a local web server and check that the dataset file is available.')
      .attr('hidden', null);
  }
}

init();
