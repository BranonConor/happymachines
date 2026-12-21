# Olive generation result

The immutable request was committed as
`b666b539800bd1d7abe8a644a5688741cb18c464`. One PixelLab Pro Flash
character request was submitted with the recorded arguments. Its request seed
was not present in the existing recorded provenance, and its prompt hash
differs from the prior duplicate Terracotta hash
`9e03f81f841a5fb9da6eb6e1600be58bea04ba751390d2c9778d6bccba8deb9e`.

The provider returned background job `7d062ad7-7e71-4d25-bfb3-4f50d6f9306b`,
character `c477347b-3233-46c5-8019-d73e6a95f32b`, initially `processing`,
`first_direction_generated: true`, eight directions and an estimate of six
subscription generations. Both the creator-image stage
`2ae8fd6b-72c1-4467-9f11-178aeb7c3366` and rotation stage
`aa3f5014-a04e-468d-8363-56226094d24c` completed. The image stage saved
image `7b6b79ad-24be-577d-b33d-c438673fee4a` and reported five generations;
the account-wide balance decreased by six total. No second request or retry
was submitted.

The completed export identifies the same character, eight 48 x 48 views and
the exact recorded prompt (UTF-8 SHA-256
`ba2b90bbb65898c8ad1ef1c2b0f962d95bc879f913959fae6dcd9bbc561d9404`).
The provider's exported metadata and `get_character` response did not expose
the seed; the job status endpoint returned HTTP 401 without credentials.
Consequently `2026122126` is the recorded request seed, not independently
verified provider metadata. The provider group was
`9cef71d4-88dd-4119-bd3c-ac7017a77a53`; raw ZIP SHA-256 is
`eb45a24d1fe7e90885203a92fab282946c48042af632151f58f9e42caf5a7057`.
The [exported metadata](olive-provider-metadata.json) is preserved separately.

Before: 1,788.20 remaining / 211.80 used of 2,000. After: 1,782.20
remaining / 217.80 used. Dollar credits remained $0, the subscription stayed
active at Tier 1, and no generation jobs failed.
