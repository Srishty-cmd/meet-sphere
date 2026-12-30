const boundedText = (value, max, { allowEmpty = false } = {}) =>
  typeof value === 'string' && value.length <= max && (allowEmpty || value.trim().length > 0);

const validEmail = (value) => boundedText(value, 254) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

module.exports = { boundedText, validEmail };
