#pragma once

#include "cJSON.h"
#include <cstddef>

class ApiCommandGroup;

// Adds the result to the reply's "data" and returns nullptr, or returns an
// error message.
using ApiCommandHandler = const char* (*)(ApiCommandGroup* group, const cJSON* data, cJSON* reply);

// One request of the app WebSocket API: {method, path, data}.
struct ApiCommand
{
    const char* method;
    const char* path;
    ApiCommandHandler handler;
    bool restartAfterReply = false;
};

// Calls a member command handler on the group that provides the command.
template <typename Group, const char* (Group::*Handler)(const cJSON*, cJSON*)>
const char* DispatchCommandToGroup(ApiCommandGroup* group, const cJSON* data, cJSON* reply)
{
    return (static_cast<Group*>(group)->*Handler)(data, reply);
}

// Commands of one feature, served by the app WebSocket API (/?api=1).
class ApiCommandGroup
{
  public:
    virtual ~ApiCommandGroup() = default;

    virtual const ApiCommand* GetCommands(size_t& count) const = 0;
};
