function reportRuntimeError(label, error) {
  console.error(`[minimal-tracker] ${label} failed`, error);
}

module.exports = {
  reportRuntimeError
};
