export default {
  tmbApiBaseUrl: 'https://api.tmb.cat/v1',
  /**
   * The only stops served, and the lines reported from each. Fixed here rather
   * than taken from the request, so that a leaked widget key can't be used to
   * spend our TMB quota on other stops.
   *
   * The response is keyed by line alone, so list each line under one stop only.
   */
  stops: [
    { id: '1143', lines: ['D50', 'V23'] },
    { id: '234', lines: ['33', '34', 'H10'] },
  ],
  maxArrivalsPerLine: 2,
  cacheTtlMs: 30 * 1000,
  requestTimeoutMs: 8 * 1000,
};
