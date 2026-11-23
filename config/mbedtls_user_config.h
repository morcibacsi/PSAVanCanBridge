// Included at the end of IDF's mbedTLS config (MBEDTLS_USER_CONFIG_FILE, set in
// CMakeLists.txt). IDF leaves PSA_WANT_ALG_RSA_PSS on even with CONFIG_MBEDTLS_RSA_C
// off (and X.509 turns PKCS#1 back on), which fails tf-psa-crypto's config check.
// The bridge uses no RSA.
#pragma once

#if !defined(CONFIG_MBEDTLS_RSA_C)
#undef PSA_WANT_ALG_RSA_PSS
#undef PSA_WANT_ALG_RSA_OAEP
#undef PSA_WANT_ALG_RSA_PKCS1V15_CRYPT
#undef PSA_WANT_ALG_RSA_PKCS1V15_SIGN
#endif
