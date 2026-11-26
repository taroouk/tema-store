/**
 * Verified TLS for the database, switched on by DATABASE_CA_CERT: the PEM text of the CA certificate
 * from Supabase → Database Settings → SSL Configuration. Without it, nothing changes (and node-postgres
 * does NOT use TLS unless the URL asks for it).
 *
 * Fails closed: a bad value throws instead of quietly connecting without verification.
 */
const URL_TLS_PARAMS = ["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert", "uselibpqcompat"];

export function databaseTls(connectionString: string | undefined, caCert: string | undefined) {
  if (!caCert?.trim()) return {};
  // Some hosts store multi-line values with literal "\n".
  const ca = caCert.replace(/\\n/g, "\n").trim();
  if (!ca.startsWith("-----BEGIN CERTIFICATE-----") || !ca.endsWith("-----END CERTIFICATE-----")) {
    throw new Error("DATABASE_CA_CERT must be a PEM certificate");
  }
  // node-postgres replaces the whole `ssl` object when the URL has any of these, dropping the CA.
  const params = new URL(connectionString ?? "").searchParams;
  const conflict = URL_TLS_PARAMS.find((name) => params.has(name));
  if (conflict) throw new Error(`Remove "${conflict}" from DATABASE_URL when DATABASE_CA_CERT is set`);
  return { ssl: { ca, rejectUnauthorized: true } };
}
