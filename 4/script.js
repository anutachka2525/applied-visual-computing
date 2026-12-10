const DATA_URL = 'dataset.json';
const VIEWBOX_SIZE = 960;
const CENTER = VIEWBOX_SIZE / 2;
const OUTER_RADIUS = 350;
const INNER_RADIUS = 54;
const LEAF_LABEL_OFFSET = 12;
const TAU = 2 * Math.PI;
// Partition-space stops map through the square-root radius scale.
const CATEGORY_RING_END = 0.18;
const SUBCATEGORY_RING_END = 0.72;
const BRANCH_RING_END = 0.88;

const svg = d3.select('#sunburst')
  .attr('viewBox', `0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`)
  .attr('aria-label', 'Static sunburst chart of coffee flavours');

const chart = svg.append('g')
  .attr('transform', `translate(${CENTER},${CENTER})`);

const arcLayer = chart.append('g');
const center = chart.append('g');

center.append('circle')
  .attr('class', 'center-circle')
  .attr('r', INNER_RADIUS - 5);

const tooltip = d3.select('#tooltip');
const tooltipTitle = tooltip.append('strong');
const tooltipDetail = tooltip.append('span');
const errorMessage = d3.select('#load-error');
const colorFallback = d3.scaleOrdinal(d3.schemeTableau10);
const formatter = new Intl.NumberFormat();

function nodeColor(node) {
  return node.data.color || (node.parent ? nodeColor(node.parent) : colorFallback(nodeName(node)));
}

function nodeName(node) {
  return node.depth === 0 ? (node.data.title || 'Coffee') : node.data.name;
}

function labelTransform(node, xScale, yScale) {
  const angle = (xScale(node.x0) + xScale(node.x1)) / 2;
  const radius = (yScale(node.y0) + yScale(node.y1)) / 2;
  const degrees = angle * 180 / Math.PI - 90;
  const flip = angle > Math.PI ? 180 : 0;
  return `rotate(${degrees}) translate(${radius},0) rotate(${flip})`;
}

function leafLabelTransform(node, xScale, yScale) {
  const angle = (xScale(node.x0) + xScale(node.x1)) / 2;
  const degrees = angle * 180 / Math.PI - 90;
  const flip = angle > Math.PI ? 180 : 0;
  return `rotate(${degrees}) translate(${yScale(node.y1) + LEAF_LABEL_OFFSET},0) rotate(${flip})`;
}

function labelFits(node, xScale, yScale) {
  const angleWidth = (xScale(node.x1) - xScale(node.x0)) *
    (yScale(node.y0) + yScale(node.y1)) / 2;
  const ringWidth = yScale(node.y1) - yScale(node.y0);
  const fontSize = node.depth >= 3 ? 8 : 10;
  const radialTextLength = node.data.name.length * fontSize * 0.52 + 2;
  return angleWidth >= fontSize + 2 && ringWidth >= radialTextLength;
}

function leafLabelFits(node, xScale, yScale) {
  const angleWidth = (xScale(node.x1) - xScale(node.x0)) *
    (yScale(node.y1) + LEAF_LABEL_OFFSET);
  return angleWidth > 10;
}

function isTerminalNote(node) {
  return node.depth >= 3 && !Array.isArray(node.data.children);
}

function arcFill(node) {
  const color = nodeColor(node);
  return isTerminalNote(node) ? d3.interpolateRgb(color, '#ffffff')(0.42) : color;
}

function arcPath(node, xScale, yScale) {
  const start = Math.max(0, xScale(node.x0));
  const end = Math.min(TAU, xScale(node.x1));

  if (end <= start) return null;

  return d3.arc()
    .startAngle(start)
    .endAngle(end)
    .padAngle(Math.min((end - start) / 2, 0.004))
    .padRadius(OUTER_RADIUS * 0.55)
    .innerRadius(Math.max(0, yScale(node.y0)))
    .outerRadius(Math.max(0, yScale(node.y1)))();
}

function showTooltip(event, node) {
  const noteCount = node.value;
  const detail = node.children
    ? `${formatter.format(noteCount)} tasting ${noteCount === 1 ? 'note' : 'notes'}`
    : isTerminalNote(node) ? 'Individual tasting note' : 'Category without child entries';

  tooltipTitle.text(node.data.name);
  tooltipDetail.text(detail);
  tooltip.attr('hidden', null);

  const wrapBounds = document.querySelector('.chart-wrap').getBoundingClientRect();
  const x = event.clientX - wrapBounds.left;
  const y = event.clientY - wrapBounds.top;
  tooltip
    .style('left', `${Math.max(8, Math.min(x + 14, wrapBounds.width - 230))}px`)
    .style('top', `${Math.max(8, y - 18)}px`);
}

function hideTooltip() {
  tooltip.attr('hidden', '');
}

function render(rootNode) {
  const x = d3.scaleLinear()
    .domain([rootNode.x0, rootNode.x1])
    .range([0, TAU]);
  const y = d3.scaleSqrt()
    .domain([0, 1])
    .range([INNER_RADIUS, OUTER_RADIUS]);
  const nodes = rootNode.descendants().filter((node) => node.depth > 0);

  const paths = arcLayer.selectAll('path.sunburst-arc')
    .data(nodes, (node) => node.data.id)
    .enter()
    .append('path')
    .attr('class', 'sunburst-arc')
    .attr('fill', arcFill)
    .attr('role', 'img')
    .attr('aria-label', (node) => `${node.data.name}, ${formatter.format(node.value)} ${node.value === 1 ? 'note' : 'notes'}`)
    .attr('d', (node) => arcPath(node, x, y))
    .on('pointerenter', (event, node) => showTooltip(event, node))
    .on('pointermove', (event, node) => showTooltip(event, node))
    .on('pointerleave', hideTooltip);

  paths.append('title')
    .text((node) => `${node.data.name} · ${formatter.format(node.value)} ${node.value === 1 ? 'note' : 'notes'}`);

  arcLayer.selectAll('text.arc-label')
    .data(nodes.filter((node) => !isTerminalNote(node)), (node) => node.data.id)
    .enter()
    .append('text')
    .attr('class', 'arc-label')
    .attr('data-depth', (node) => node.depth)
    .attr('text-anchor', 'middle')
    .attr('dy', '0.32em')
    .attr('transform', (node) => labelTransform(node, x, y))
    .style('opacity', (node) => labelFits(node, x, y) ? 1 : 0)
    .text((node) => node.data.name);

  const outerLabels = arcLayer.selectAll('text.leaf-label')
    .data(nodes.filter(isTerminalNote), (node) => node.data.id)
    .enter()
    .append('text')
    .attr('class', 'leaf-label')
    .attr('dy', '0.32em')
    .attr('text-anchor', (node) => (x(node.x0) + x(node.x1)) / 2 > Math.PI ? 'end' : 'start')
    .attr('fill', (node) => d3.color(nodeColor(node)).darker(0.45))
    .attr('transform', (node) => leafLabelTransform(node, x, y))
    .style('opacity', (node) => leafLabelFits(node, x, y) ? 1 : 0)
    .text((node) => node.data.name);

  outerLabels.append('title')
    .text((node) => node.data.name);
}

function prepareHierarchy(data) {
  if (!data || !Array.isArray(data.categories) || !data.categories.length) {
    throw new Error('The dataset must contain a non-empty categories array.');
  }

  const hierarchy = d3.hierarchy(data, (node) => node.categories || node.children);
  hierarchy.sum((node) => {
    const hasChildren = (node.categories && node.categories.length) ||
      (node.children && node.children.length);
    return hasChildren ? 0 : 1;
  });
  const partition = d3.partition().size([TAU, 1]);
  partition(hierarchy);
  hierarchy.each((node) => {
    if (node.depth === 0) {
      node.y0 = 0;
      node.y1 = 0;
    } else if (node.depth === 1) {
      node.y0 = 0;
      node.y1 = CATEGORY_RING_END;
    } else if (node.depth === 2) {
      node.y0 = CATEGORY_RING_END;
      node.y1 = SUBCATEGORY_RING_END;
    } else if (node.depth === 3) {
      node.y0 = SUBCATEGORY_RING_END;
      node.y1 = BRANCH_RING_END;
    } else {
      node.y0 = BRANCH_RING_END;
      node.y1 = 1;
    }
  });

  return hierarchy;
}

async function init() {
  try {
    const data = await d3.json(DATA_URL);
    render(prepareHierarchy(data));
  } catch (error) {
    console.error('Unable to render the coffee flavour sunburst.', error);
    errorMessage
      .text('Could not load dataset.json. Open this page through a local web server and check that the dataset file is available.')
      .attr('hidden', null);
  }
}

init();
