"""Optional live review through the Claude API. Needs `pip install anthropic` and your own credentials."""
import os
from . import cases

MODEL = os.environ.get("GHOSTLINE_MODEL", "")
NO_MODEL = "Set GHOSTLINE_MODEL to the Claude model ID you want to use, then start the game again. Or use the packet file instead."


def available():
    try:
        import anthropic  # noqa: F401
        return True
    except ImportError:
        return False


def review(packet):
    """Return a verdict dict. Raises RuntimeError with a message fit for the player."""
    import anthropic
    if not MODEL:
        raise RuntimeError(NO_MODEL)
    try:
        client = anthropic.Anthropic()
        r = client.beta.messages.create(
            model=MODEL, max_tokens=16000,
            betas=["server-side-fallback-2026-07-01"], fallbacks="default",      # security topics can trip a safety classifier
            output_config={"effort": "high", "format": {"type": "json_schema", "schema": cases.SCHEMA}},
            messages=[{"role": "user", "content": packet + "\nReply with the JSON object only."}])
    except anthropic.AuthenticationError:
        raise RuntimeError("Claude rejected the credentials. Check ANTHROPIC_API_KEY.")
    except anthropic.RateLimitError:
        raise RuntimeError("Rate limited. Wait a minute, then submit the review again.")
    except anthropic.APIStatusError as e:
        raise RuntimeError("The API returned an error (%s): %s" % (e.status_code, e.message))
    except anthropic.APIConnectionError:
        raise RuntimeError("Could not reach the Claude API. Check the network, or use the packet file instead.")
    except (anthropic.AnthropicError, TypeError) as e:
        raise RuntimeError("Could not start a review: %s" % e)
    if r.stop_reason != "end_turn":
        raise RuntimeError("The review stopped early (%s). Try again, or use the packet file." % r.stop_reason)
    text = "".join(b.text for b in r.content if b.type == "text")
    try:
        return cases.read_verdict(text)
    except ValueError as e:
        raise RuntimeError("The review came back in the wrong shape: %s" % e)
