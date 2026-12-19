export default {
  tmbApiBaseUrl: 'https://api.tmb.cat/v1',
  /**
   * The only stops served. Fixed here rather than taken from the request: the
   * endpoint is public, so a stop parameter would let anyone spend our TMB quota.
   */
  stopIds: ['1143', '234'],
  maxArrivalsPerStop: 10,
  cacheTtlMs: 30 * 1000,
  requestTimeoutMs: 8 * 1000,
};
