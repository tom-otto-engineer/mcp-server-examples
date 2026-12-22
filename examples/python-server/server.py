"""A small MCP server in Python: semantic-version helpers for release work."""

import re
from typing import Annotated, Literal

from pydantic import Field

from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError

mcp = MCPServer("semver-helper", version="1.0.0")

SEMVER = re.compile(r"^v?(\d+)\.(\d+)\.(\d+)$")


@mcp.tool()
def bump_version(
    version: Annotated[str, Field(description="Current version as MAJOR.MINOR.PATCH, e.g. 1.4.2 or v1.4.2")],
    change: Annotated[
        Literal["major", "minor", "patch"],
        Field(description="major for breaking changes, minor for new features, patch for fixes"),
    ],
) -> str:
    """Return the next semantic version after a release of the given kind.

    Resets the lower parts to zero (1.4.2 + minor = 1.5.0) and keeps a leading v if there was one.
    """
    match = SEMVER.match(version.strip())
    if not match:
        # ToolError is an expected failure: the model sees this message and can retry.
        raise ToolError(f"{version!r} is not a version like 1.4.2 (MAJOR.MINOR.PATCH)")
    major, minor, patch = (int(part) for part in match.groups())
    if change == "major":
        major, minor, patch = major + 1, 0, 0
    elif change == "minor":
        minor, patch = minor + 1, 0
    else:
        patch += 1
    prefix = "v" if version.strip().startswith("v") else ""
    return f"{prefix}{major}.{minor}.{patch}"


@mcp.resource("semver://rules", mime_type="text/markdown")
def semver_rules() -> str:
    """When to bump major, minor or patch."""
    return (
        "# Semantic versioning\n\n"
        "- MAJOR: you removed or changed a tool, argument or result shape.\n"
        "- MINOR: you added a tool or an optional argument.\n"
        "- PATCH: you fixed a bug without changing any tool's contract.\n"
    )


if __name__ == "__main__":
    mcp.run()  # stdio by default: the client starts this process and talks over stdin/stdout
