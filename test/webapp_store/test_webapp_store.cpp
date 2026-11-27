// The web app on littlefs (src/Helpers/WebApp/WebAppStore.*): upload checks, the swap
// and what a cut-off upload or power loss leaves. Run with
// python test/webapp_store/run_tests.py.
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <sys/stat.h>
#include <unistd.h>

#include "Helpers/WebApp/WebAppStore.hpp"

static int failures = 0;
static void Check(bool ok, const char* what)
{
    if (!ok)
    {
        std::printf("FAIL: %s\n", what);
        failures++;
    }
}

static std::string Envelope(const char* content)
{
    return std::string(WebAppStore::ENVELOPE_PREFIX) + content + "\"}";
}

static std::string Sha(const std::string& data)
{
    Sha256 sha;
    sha.Update(reinterpret_cast<const uint8_t*>(data.data()), data.size());
    char hex[65];
    sha.FinalHex(hex);
    return hex;
}

// Uploads data in pieces of `piece` bytes; announced size and SHA as given.
static const char* Upload(WebAppStore& store, const std::string& data, size_t size, const std::string& sha,
                          size_t piece = 7)
{
    const char* problem = store.BeginUpload(size, sha.c_str());
    for (size_t at = 0; problem == nullptr && at < data.size(); at += piece)
    {
        const size_t n = data.size() - at < piece ? data.size() - at : piece;
        problem = store.Write(reinterpret_cast<const uint8_t*>(data.data()) + at, n);
    }
    return problem != nullptr ? problem : store.FinishUpload();
}

int main()
{
    // SHA-256 against known answers
    Check(Sha("") == "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", "sha256 of nothing");
    Check(Sha("abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "sha256 of abc");
    Check(Sha(std::string(1000, 'a')) == "41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3",
          "sha256 over several blocks");

    char dir[] = "/tmp/webapp_store_XXXXXX";
    if (mkdtemp(dir) == nullptr)
    {
        std::printf("FAIL: no temporary folder\n");
        return 1;
    }
    std::string www = std::string(dir) + "/www";

    WebAppStore store(www.c_str());
    Check(!store.Load() && !store.Installed() && store.Id()[0] == '\0', "no app at first");
    uint8_t buffer[64];
    Check(store.Read(0, buffer, sizeof buffer) == -1, "nothing to read without an app");

    const std::string app = Envelope("console.log(1);");
    const unsigned before = store.Generation();
    Check(Upload(store, app, app.size(), Sha(app)) == nullptr, "a good upload is accepted");
    Check(store.Installed() && store.Size() == app.size() && Sha(app).compare(0, 32, store.Id()) == 0,
          "installed: size and ID (first 32 hex digits of the SHA-256)");
    Check(store.Generation() != before, "a new app changes the generation");
    long n = store.Read(10, buffer, 5);
    Check(n == 5 && memcmp(buffer, app.data() + 10, 5) == 0, "read at an offset");
    Check(store.Read(app.size() - 2, buffer, sizeof buffer) == 2, "read past the end stops at the end");

    const std::string newer = Envelope("console.log(2);");
    const std::string oldId = store.Id();
    // every refused upload leaves the installed app as it was
    Check(Upload(store, newer, newer.size(), Sha(app)) != nullptr, "wrong SHA-256 is refused");
    Check(store.Installed() && oldId == store.Id(), "  the old app stays");
    Check(Upload(store, newer.substr(0, 20), newer.size(), Sha(newer)) != nullptr, "a cut-off upload is refused");
    Check(oldId == store.Id(), "  the old app stays");
    Check(Upload(store, newer, newer.size() - 3, Sha(newer)) != nullptr, "more than announced is refused");
    Check(oldId == store.Id(), "  the old app stays");
    const std::string other = "{\"something\":\"else\"}" + std::string(80, ' ') + "}";
    Check(Upload(store, other, other.size(), Sha(other)) != nullptr, "a file that isn't the app is refused");
    Check(store.BeginUpload(newer.size(), "1234") != nullptr, "a short SHA-256 is refused");
    Check(store.BeginUpload(newer.size(), std::string(64, 'g').c_str()) != nullptr, "a non-hex SHA-256 is refused");
    Check(store.BeginUpload(WebAppStore::MAX_SIZE + 1, Sha(newer).c_str()) != nullptr, "too large is refused");
    std::string upper = Sha(newer);
    for (auto& c : upper)
    {
        c = static_cast<char>(toupper(c));
    }
    Check(Upload(store, newer, newer.size(), upper) == nullptr && Sha(newer).compare(0, 32, store.Id()) == 0,
          "an upper-case SHA-256 is fine; the new app replaces the old");

    // power loss in the middle of an upload: the temporary file is left behind, the app stays
    Check(store.BeginUpload(app.size(), Sha(app).c_str()) == nullptr, "an upload starts");
    store.Write(reinterpret_cast<const uint8_t*>(app.data()), 10);
    WebAppStore restarted(www.c_str());
    Check(restarted.Load() && Sha(newer).compare(0, 32, restarted.Id()) == 0,
          "after a restart mid-upload the previous app is still the one installed");
    store.AbortUpload();
    Check(Upload(restarted, app, app.size(), Sha(app)) == nullptr, "a later upload still works");

    std::string cleanup = std::string("rm -rf ") + dir;
    (void)system(cleanup.c_str());
    if (failures)
    {
        std::printf("%d web app store check(s) failed\n", failures);
        return 1;
    }
    std::printf("web app store tests passed\n");
    return 0;
}
