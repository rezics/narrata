# REZICS choice authoring

The current Hosted Book export contains the checked reader publication, its ancestor and host content.
The author server keeps the original draft records in its process. Production Studio needs the durable
source and exact placement bindings used to build that publication.

## Pilot source

Run `NARRATA_HOSTED_BOOK_EXPORT_AUTHOR=1 task hosted-book:export` to export the checked
`DraftRecord` set for Harbor Lights from the same publication that produces the reader fixture.
The optional `.temp/harbor-lights-author-7/source.json` file contains canonical record JSON by
record key, the common bilingual outline and passage ranges by fixture chapter. Export checks
that the emitted records and outline reproduce the exact artifact and publication with its
ancestor. Keep the source file on the author side.

The reader host export `host.json` includes `choicesByNode` for the full published graph. It maps
stable Narrata node IDs to ordered option IDs and label keys from the same checked source.
Use that projection after full graph admission. Reader route labels come from the saved route.

The REZICS import binds each editable chapter occurrence and language to its exact native Post ID,
revision and digest, narrative content unit and admitted placement ranges. A range identifies the
Narrata package, graph and passage node with its permitted block anchors. The quay spans several
passages. Its chapter-end choice belongs to the remainder passage. When multiple passages can use an
anchor, the author must identify the intended passage before creating a point.

REZICS owns localized text. It prepares option label changes in durable, versioned native content
storage and supplies their references to Narrata. A lost response must leave the host able to recover
the prepared labels. Release preparation selects exact label revisions alongside chapter revisions.

## Planned authoring API

REZICS admits the author for the exact work, chapter occurrence, native Post revision and content
language on every call. The native backend forwards the request using a separate server authoring
credential and the admitted account ID. It strips browser-supplied authority headers. Narrata checks
the exact chapter binding before reading or changing author records.

Both operations use `POST` with bounded JSON under `/narrata-author/v1/:workId/:chapterOccurrenceId`.
The shared selection is `document: {postId, revisionId, sha256}` and `language`.

| Operation | Additional request fields | Response |
| --- | --- | --- |
| `/load` | None | Author revision, admitted placements and destinations, existing choices and staged marker IDs |
| `/save` | `expectedAuthorRevision`, `commandId`, `markerId`, optional existing `choicePointId`, admitted `placementId` for a new point, and ordered `options` | Acknowledged revision and saved choice with stable option and marker IDs |

Each option carries its existing ID when editing, a native label reference, an admitted destination
ID for new or replaced outcomes, and optional `visibleIf`, `enabledIf` and `effects`. An existing
option keeps its outcome when no replacement destination is supplied. Keep its disabled reason.
The first pilot can add branch targets in the current graph, following the target node's existing
call, return or ending behavior. Studio resolves the returned labels and offers the placements
admitted for the saved native selection.

Use private, no-store responses. An invalid server credential returns `401`. An unavailable
authoring scope returns `404`. A changed selection or conflicting command replay returns `409`.
Authoring diagnostics return `422`. Respect the engine limits of 128 options per point and 64
points per passage, and page larger chapter reads in stable placement and point order.

## Storage and release

Store canonical checked author records by work and record identity in PostgreSQL. Maintain an exact
work revision head and immutable changes by work and revision. Index choices by passage and
placements by chapter occurrence. Key command receipts by work, account and command ID, recording
the request digest and acknowledged revision. An identical replay returns that receipt after fresh
host admission. Reusing a command ID with different parameters returns conflict.

Use Narrata to mint point and option IDs and check the choice record and updated passage header.
Persist the records, `choice_order`, revision and command receipt in one transaction under the
expected author revision. Use the stable native marker ID as the point's placement anchor. Preserve
existing option IDs and respect Narrata's tombstones when removing authored identities.

A new point stays staged until the native draft with its marker is saved. Reloading choices for the
current chapter can recover that stage when placement changed before the response arrived. Publish
separately from exact native chapter and label revisions. Check the canonical records, marker
identity and order inside each passage, content outlines for every published language, prior
artifact, graph registration and native accessibility before advancing the current release.

Verify replay after restart, concurrent writes, a stale native draft, a staged point with no marker
and an existing save reopening its original artifact after a later publication.

[REZICS integration](rezics.md) · [Choice Graph](../choice-graph.md)
