// MBMAPI is the client generated from contracts/server-api.yaml (openapi-generator-config.yaml) and
// nothing else. Only MBMCore imports it and turns the answers into its own models (Answers.swift).
//
// Enums in the server's answers are open (scripts/contracts.ts): the generator turns
// `anyOf: [enum, string]` into a struct with `value1`, the value as this app knows it, and `value2`, the
// text. A value added on the server after this app was built arrives as text only, instead of failing
// the whole answer.

/** A generated open enum. Conform its struct with an empty extension; the members come from the generator. */
package protocol OpenEnum: Hashable, Sendable {
    associatedtype Known: RawRepresentable & CaseIterable & Hashable & Sendable where Known.RawValue == String
    var value1: Known? { get }
    var value2: String? { get }
}

extension OpenEnum {
    /** The text the server sent. */
    package var text: String { value1?.rawValue ?? value2 ?? "" }

    /** Every value of the contract, for the test that MBMCore's own enums know them all. */
    package static var contractValues: [String] { Known.allCases.map(\.rawValue) }
}

// The open enums the apps read.
extension Operations.Status.Output.Ok.Body.JsonPayload.StatePayload: OpenEnum {}
extension Operations.Profile.Output.Ok.Body.JsonPayload.SettingsPayload.ThemePayload: OpenEnum {}
extension Operations.Profile.Output.Ok.Body.JsonPayload.CardsPayloadPayload._TypePayload: OpenEnum {}
extension Operations.ListOrders.Output.Ok.Body.JsonPayload.OrdersPayloadPayload.Case1Payload.UnitPayload: OpenEnum {}
extension Components.Schemas.Account.IconPayload: OpenEnum {}
extension Components.Schemas.Account.AccessPayload: OpenEnum {}
extension Components.Schemas.Account.ColorPayload: OpenEnum {}
extension Components.Schemas.AccountGroup.IconPayload: OpenEnum {}
extension Components.Schemas.AccountGroup.ColorPayload: OpenEnum {}
extension Components.Schemas.Category.IconPayload: OpenEnum {}
extension Components.Schemas.Category.ColorPayload: OpenEnum {}
extension Components.Schemas.Transaction.StatusPayload: OpenEnum {}
extension Components.Schemas.SyncRun.StatusPayload: OpenEnum {}
extension Components.Schemas.Transfer.StatusPayload: OpenEnum {}
extension Components.Schemas.Transfer.ExecutionPayload: OpenEnum {}
extension Components.Schemas.Transfer.ActionPayload: OpenEnum {}
extension Components.Schemas.Transfer.RecurrencePayload.UnitPayload: OpenEnum {}
extension Components.Schemas.Transfer.VopPayload.ResultPayload: OpenEnum {}
extension Components.Schemas.Transfer.PreviousPayload.RecurrencePayload.UnitPayload: OpenEnum {}
