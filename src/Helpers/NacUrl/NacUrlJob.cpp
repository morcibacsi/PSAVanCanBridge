#include "Helpers/NacUrl/NacUrlJob.hpp"
#include <cstdio>
#include <cstring>

bool NacUrlJob::Start(Action action, const uint8_t ip[4], Mode mode)
{
    if (action == Action::None || !_mutex.Lock(LOCK_TIMEOUT_MS))
    {
        return false;
    }
    if (_running.load() || !_lock.TryAcquire())
    {
        _mutex.Unlock();
        return false;
    }
    _pendingAction = action;
    _pendingMode = mode;
    if (ip != nullptr)
    {
        memcpy(_pendingIp, ip, sizeof(_pendingIp));
    }
    _startPending = true;
    _status = Status{};
    _status.state = State::Running;
    _status.action = action;
    _status.step = 1;
    _status.steps = action == Action::Restart ? NacUrl::RestartScript.stepCount
                  : action == Action::Read ? NacUrl::ReadScript.stepCount
                  : NacUrl::WriteScript.stepCount;
    _running.store(true);
    _mutex.Unlock();
    return true;
}

void NacUrlJob::Process(uint64_t now)
{
    if (!_running.load())
    {
        return;
    }

    if (_startPending)
    {
        // _startPending and the parameters were written before _running.
        char url[NacUrl::URL_FIELD_LENGTH + 1] = {};
        size_t urlLength = 0;
        const UdsScript* script = &NacUrl::ReadScript;
        switch (_pendingAction)
        {
            case Action::Set:
                urlLength = _pendingMode == Mode::Loader
                    ? NacUrl::BuildLoaderUrl(_pendingIp, url, sizeof(url))
                    : NacUrl::BuildBridgeUrl(_pendingIp, url, sizeof(url));
                script = &NacUrl::WriteScript;
                break;
            case Action::Restore:
                urlLength = sizeof(NacUrl::FACTORY_URL) - 1;
                memcpy(url, NacUrl::FACTORY_URL, urlLength);
                script = &NacUrl::WriteScript;
                break;
            case Action::Restart:
                script = &NacUrl::RestartScript;
                break;
            default:
                break;
        }
        _startPending = false;
        if (!_runner.Start(*script, reinterpret_cast<const uint8_t*>(url), urlLength, now))
        {
            if (_mutex.Lock(LOCK_TIMEOUT_MS))
            {
                _status.state = State::Failed;
                snprintf(_status.error, sizeof(_status.error), "Could not start the job");
                _mutex.Unlock();
            }
            Finish();
            return;
        }
    }
    else
    {
        _runner.Process(now);
    }

    if (_mutex.Lock(LOCK_TIMEOUT_MS))
    {
        UpdateStatus();
        _mutex.Unlock();
    }
}

void NacUrlJob::UpdateStatus()
{
    _status.step = _runner.Step();
    _status.steps = _runner.Steps();
    switch (_runner.GetState())
    {
        case UdsScriptRunner::State::Done:
            _status.state = State::Done;
            if (_status.action == Action::Restart)
            {
                _status.restartRequested = _runner.ResetRequested();
            }
            else if (_runner.ZoneLength() >= NacUrl::URL_PSA_OFFSET + NacUrl::URL_FIELD_LENGTH)
            {
                _status.hasUrl = true;
                _status.kind = NacUrl::Classify(
                    _runner.Zone() + NacUrl::URL_PSA_OFFSET, NacUrl::URL_FIELD_LENGTH, _status.url, _status.ip);
            }
            Finish();
            break;
        case UdsScriptRunner::State::Failed:
            _status.state = State::Failed;
            snprintf(_status.error, sizeof(_status.error), "%s", _runner.Error());
            Finish();
            break;
        default:
            break;
    }
}

void NacUrlJob::Finish()
{
    _running.store(false);
    _lock.Release();
}

NacUrlJob::Status NacUrlJob::GetStatus()
{
    Status status;
    if (_mutex.Lock(LOCK_TIMEOUT_MS))
    {
        status = _status;
        _mutex.Unlock();
    }
    else
    {
        // Process holds the lock only briefly; report the job as still running.
        status.state = State::Running;
    }
    return status;
}

const char* NacUrlJob::ActionName(Action action)
{
    switch (action)
    {
        case Action::Read: return "read";
        case Action::Set: return "set";
        case Action::Restore: return "restore";
        case Action::Restart: return "restart";
        default: return "";
    }
}
