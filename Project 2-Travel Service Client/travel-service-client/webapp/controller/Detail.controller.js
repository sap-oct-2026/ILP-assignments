sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/core/Fragment",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/model/json/JSONModel",
    "sap/ui/core/library"
], (Controller, Fragment, MessageToast, MessageBox, JSONModel, coreLibrary) => {
    "use strict";

    const ValueState = coreLibrary.ValueState;

    return Controller.extend("project2.travelserviceclient.controller.Detail", {
        onInit() {
            this.getView().setModel(new JSONModel(this._getEmptyBookingForm()), "bookingForm");
            this.getView().setModel(new JSONModel({ amount: "", status: "Reserved" }), "bookingEditForm");
            const oRoute = this.getOwnerComponent().getRouter().getRoute("RouteDetail");
            oRoute.attachPatternMatched(this.onRouteMatched, this);

        },

        onRouteMatched(oEvent) {
            const sTravelID = oEvent.getParameter("arguments").ID;

            this.byId("pageDetail").unbindElement();
            this.byId("pageDetail").bindElement({
                path: "/Travels(" + sTravelID + ")",
                parameters: {
                    $expand: "customer,agency,bookings"
                }
            });
        },

        _isWriteBlocked() {
            return this._bWriting || this._bTravelEditing;
        },

        async onConfirm() {
            if (this._isWriteBlocked()) {
                return;
            }

            const oContext = this.byId("pageDetail").getBindingContext();
            if (!oContext) {
                MessageBox.error("No Travel is loaded to confirm.");
                return;
            }

            const oPage = this.byId("pageDetail");
            this._bWriting = true;
            oPage.setBusy(true);
            try {
                await oContext.setProperty("status", "Confirmed", "$direct", false);
                MessageToast.show("Travel confirmed");
            } catch (oError) {
                MessageBox.error("Could not confirm the Travel: " + oError.message);
            } finally {
                this._bWriting = false;
                oPage.setBusy(false);
            }
        },

        onDelete() {
            if (this._isWriteBlocked()) {
                return;
            }

            MessageBox.confirm("Are you sure you want to delete this Travel?", {
                title: "Delete Travel",
                actions: [MessageBox.Action.DELETE, MessageBox.Action.CANCEL],
                emphasizedAction: MessageBox.Action.DELETE,
                onClose: (sAction) => {
                    if (sAction === MessageBox.Action.DELETE) {
                        this._deleteTravel();
                    }
                }
            });
        },

        async onEditTravel() {
            if (this._isWriteBlocked()) {
                return;
            }

            const oTravelContext = this.byId("pageDetail").getBindingContext();
            if (!oTravelContext) {
                MessageBox.error("No Travel is loaded to edit.");
                return;
            }

            this._bTravelEditing = true;
            this._oEditingTravelContext = oTravelContext;
            this._setTravelActionsEnabled(false);
            try {
                const oDialog = await this._getTravelEditDialog();
                await this._bindTravelEditPanel(oTravelContext);
                this._clearTravelEditValidation();
                oDialog.open();
            } catch (oError) {
                this._bTravelEditing = false;
                this._oEditingTravelContext = null;
                this._setTravelActionsEnabled(true);
                MessageBox.error("Could not open the Travel editor: " + oError.message);
            }
        },

        onCancelTravelEdit() {
            if (this._bTravelSaving) {
                return;
            }

            this.getView().getModel().resetChanges("travelChanges");
            this._finishTravelEdit();
            this._refreshDetailBinding();
        },

        async onSaveTravelEdit() {
            if (!this._bTravelEditing || this._bTravelSaving) {
                return;
            }

            if (!this._validateTravelEditForm()) {
                return;
            }

            const oModel = this.getView().getModel();
            if (!oModel.hasPendingChanges("travelChanges")) {
                this._finishTravelEdit();
                MessageToast.show("No changes to save");
                return;
            }

            const oDialog = this._oTravelEditDialog;
            const oPage = this.byId("pageDetail");
            this._bTravelSaving = true;
            this._bWriting = true;
            oDialog.setBusy(true);
            oPage.setBusy(true);
            this.byId("saveTravelEditButton").setEnabled(false);
            this.byId("cancelTravelEditButton").setEnabled(false);

            try {
                await oModel.submitBatch("travelChanges");
                if (oModel.hasPendingChanges("travelChanges")) {
                    MessageBox.error("The changes were not saved. Correct the values and try again, or cancel.");
                    return;
                }

                this._finishTravelEdit();
                this._refreshDetailBinding();
                MessageToast.show("Travel saved");
            } catch (oError) {
                MessageBox.error("Could not send the Travel changes: " + oError.message);
            } finally {
                this._bTravelSaving = false;
                this._bWriting = false;
                oDialog.setBusy(false);
                oPage.setBusy(false);
                if (this._bTravelEditing) {
                    this.byId("saveTravelEditButton").setEnabled(true);
                    this.byId("cancelTravelEditButton").setEnabled(true);
                }
            }
        },

        _getTravelEditDialog() {
            if (!this._pTravelEditDialog) {
                this._pTravelEditDialog = Fragment.load({
                    id: this.getView().getId(),
                    name: "project2.travelserviceclient.view.fragments.EditTravel",
                    controller: this
                }).then((oDialog) => {
                    this._oTravelEditDialog = oDialog;
                    this.getView().addDependent(oDialog);
                    oDialog.setEscapeHandler((oClosePromise) => {
                        if (!this._bTravelSaving) {
                            this.onCancelTravelEdit();
                        }
                        oClosePromise.reject();
                    });
                    return oDialog;
                }).catch((oError) => {
                    this._pTravelEditDialog = null;
                    throw oError;
                });
            }

            return this._pTravelEditDialog;
        },

        async _bindTravelEditPanel(oTravelContext) {
            const oPanel = this.byId("editPanel");
            oPanel.unbindElement();
            oPanel.bindElement({
                path: oTravelContext.getPath(),
                parameters: {
                    $$updateGroupId: "travelChanges"
                }
            });
            const oEditContext = oPanel.getBindingContext();
            if (!oEditContext) {
                throw new Error("The edit binding did not provide a Travel context.");
            }
            await oEditContext.requestObject();
        },

        _validateTravelEditForm() {
            const oDescriptionInput = this.byId("editTravelDescriptionInput");
            const oDestinationInput = this.byId("editTravelDestinationInput");
            const oPriceInput = this.byId("editTravelPriceInput");
            const aInputs = [oDescriptionInput, oDestinationInput, oPriceInput];
            if (aInputs.some((oInput) => oInput.getValueState() === ValueState.Error)) {
                MessageBox.error("Correct the invalid values before saving.");
                return false;
            }

            const sDescription = oDescriptionInput.getValue().trim();
            const sDestination = oDestinationInput.getValue().trim();
            const sPrice = oPriceInput.getValue().trim();
            const nPrice = Number(sPrice);
            if (!sDescription || sDescription.length > 160) {
                MessageBox.error("Enter a description of 1 to 160 characters.");
                return false;
            }
            if (!sDestination || sDestination.length > 90) {
                MessageBox.error("Enter a destination of 1 to 90 characters.");
                return false;
            }
            if (!sPrice || !Number.isFinite(nPrice) || nPrice < 0) {
                MessageBox.error("Enter a valid, non-negative total price.");
                return false;
            }

            return true;
        },

        _clearTravelEditValidation() {
            [
                "editTravelDescriptionInput",
                "editTravelDestinationInput",
                "editTravelPriceInput"
            ].forEach((sId) => {
                const oInput = this.byId(sId);
                oInput.setValueState(ValueState.None);
                oInput.setValueStateText("");
            });
        },

        _setTravelActionsEnabled(bEnabled) {
            this.byId("confirmTravelButton").setEnabled(bEnabled);
            this.byId("editTravelButton").setEnabled(bEnabled);
            this.byId("deleteTravelButton").setEnabled(bEnabled);
        },

        _finishTravelEdit() {
            this.byId("editPanel").unbindElement();
            this._clearTravelEditValidation();
            this._oEditingTravelContext = null;
            this._bTravelEditing = false;
            this._setTravelActionsEnabled(true);
            this._oTravelEditDialog.close();
        },

        async onCreateBooking() {
            if (this._isWriteBlocked()) {
                return;
            }

            this._resetBookingForm();
            try {
                const oDialog = await this._getBookingCreateDialog();
                oDialog.open();
            } catch (oError) {
                MessageBox.error("Could not open the Booking form: " + oError.message);
            }
        },

        onCancelCreateBooking() {
            if (this._isWriteBlocked()) {
                return;
            }

            this._resetBookingForm();
            this._oBookingCreateDialog.close();
        },

        async onSubmitCreateBooking() {
            if (this._isWriteBlocked()) {
                return;
            }

            const oBookingData = this._getValidatedBookingData();
            if (!oBookingData) {
                return;
            }

            const oDialog = this._oBookingCreateDialog;
            const oPage = this.byId("pageDetail");
            const oModel = this.getView().getModel();
            let oBinding;
            let oNewContext;
            this._bWriting = true;
            oPage.setBusy(true);
            oDialog.setBusy(true);

            const onCreateCompleted = async (oEvent) => {
                if (oEvent.getParameter("context") !== oNewContext) {
                    return;
                }

                oBinding.detachCreateCompleted(onCreateCompleted);
                try {
                    if (oEvent.getParameter("success")) {
                        await oNewContext.created();
                        this._refreshDetailBinding();
                        this._resetBookingForm();
                        oDialog.close();
                        MessageToast.show("Booking created");
                    } else {
                        await oNewContext.delete("$direct");
                        MessageBox.error("The service rejected the Booking. Check the values and try again.");
                    }
                } catch (oError) {
                    MessageBox.error("Could not create the Booking: " + oError.message);
                } finally {
                    oBinding.destroy();
                    this._bWriting = false;
                    oDialog.setBusy(false);
                    oPage.setBusy(false);
                }
            };

            try {
                oBinding = oModel.bindList("/Bookings", null, null, null, {
                    $$updateGroupId: "$direct"
                });
                oBinding.attachCreateCompleted(onCreateCompleted);
                oNewContext = oBinding.create(oBookingData, true);
            } catch (oError) {
                if (oBinding) {
                    oBinding.detachCreateCompleted(onCreateCompleted);
                    oBinding.destroy();
                }
                this._bWriting = false;
                oDialog.setBusy(false);
                oPage.setBusy(false);
                MessageBox.error("Could not create the Booking: " + oError.message);
            }
        },

        async onEditBooking(oEvent) {
            if (this._isWriteBlocked()) {
                return;
            }

            const oBookingContext = oEvent.getSource().getBindingContext();
            if (!oBookingContext) {
                MessageBox.error("No Booking is available to edit.");
                return;
            }

            const vAmount = oBookingContext.getProperty("amount");
            this._oEditingBookingContext = oBookingContext;
            this.getView().getModel("bookingEditForm").setData({
                amount: vAmount === null || vAmount === undefined ? "" : String(vAmount),
                status: oBookingContext.getProperty("status") || "Reserved"
            });

            try {
                const oDialog = await this._getBookingEditDialog();
                oDialog.open();
            } catch (oError) {
                this._oEditingBookingContext = null;
                MessageBox.error("Could not open the Booking editor: " + oError.message);
            }
        },

        onCancelEditBooking() {
            if (this._isWriteBlocked()) {
                return;
            }

            this._oEditingBookingContext = null;
            this.getView().getModel("bookingEditForm").setData({ amount: "", status: "Reserved" });
            this._oBookingEditDialog.close();
        },

        async onSaveEditBooking() {
            if (this._isWriteBlocked()) {
                return;
            }

            const oBookingContext = this._oEditingBookingContext;
            if (!oBookingContext) {
                MessageBox.error("No Booking is loaded to edit.");
                return;
            }

            const oForm = this.getView().getModel("bookingEditForm").getData();
            const sAmount = oForm.amount.trim();
            const nAmount = Number(sAmount);
            const sStatus = oForm.status;
            if (!sAmount || !Number.isFinite(nAmount) || nAmount < 0) {
                MessageBox.error("Enter a valid, non-negative Booking amount.");
                return;
            }
            if (["Reserved", "Cancelled"].indexOf(sStatus) === -1) {
                MessageBox.error("Select a valid Booking status.");
                return;
            }

            const sAmountToSave = nAmount.toFixed(2);
            const vCurrentAmount = oBookingContext.getProperty("amount");
            const sCurrentAmount = vCurrentAmount === null || vCurrentAmount === undefined ?
                "" : Number(vCurrentAmount).toFixed(2);
            const aChanges = [];
            if (sAmountToSave !== sCurrentAmount) {
                aChanges.push(["amount", sAmountToSave]);
            }
            if (sStatus !== oBookingContext.getProperty("status")) {
                aChanges.push(["status", sStatus]);
            }

            if (aChanges.length === 0) {
                this._oEditingBookingContext = null;
                this.getView().getModel("bookingEditForm").setData({ amount: "", status: "Reserved" });
                this._oBookingEditDialog.close();
                MessageToast.show("No Booking changes to save");
                return;
            }

            const oDialog = this._oBookingEditDialog;
            const oPage = this.byId("pageDetail");
            this._bWriting = true;
            oPage.setBusy(true);
            oDialog.setBusy(true);
            try {
                for (let i = 0; i < aChanges.length; i += 1) {
                    await oBookingContext.setProperty(aChanges[i][0], aChanges[i][1], "$direct", false);
                }
                this._refreshDetailBinding();
                this._oEditingBookingContext = null;
                this.getView().getModel("bookingEditForm").setData({ amount: "", status: "Reserved" });
                oDialog.close();
                MessageToast.show("Booking updated");
            } catch (oError) {
                MessageBox.error("Could not update the Booking: " + oError.message);
            } finally {
                this._bWriting = false;
                oDialog.setBusy(false);
                oPage.setBusy(false);
            }
        },

        onDeleteBooking(oEvent) {
            if (this._isWriteBlocked()) {
                return;
            }

            const oBookingContext = oEvent.getSource().getBindingContext();
            if (!oBookingContext) {
                MessageBox.error("No Booking is available to delete.");
                return;
            }

            MessageBox.confirm("Delete Booking " + oBookingContext.getProperty("bookingNo") + "?", {
                title: "Delete Booking",
                actions: [MessageBox.Action.DELETE, MessageBox.Action.CANCEL],
                emphasizedAction: MessageBox.Action.DELETE,
                onClose: (sAction) => {
                    if (sAction === MessageBox.Action.DELETE) {
                        this._deleteBooking(oBookingContext);
                    }
                }
            });
        },

        async _deleteBooking(oBookingContext) {
            if (this._isWriteBlocked()) {
                return;
            }

            const oPage = this.byId("pageDetail");
            this._bWriting = true;
            oPage.setBusy(true);
            try {
                await oBookingContext.delete("$direct");
                this._refreshDetailBinding();
                MessageToast.show("Booking deleted");
            } catch (oError) {
                MessageBox.error("Could not delete the Booking: " + oError.message);
            } finally {
                this._bWriting = false;
                oPage.setBusy(false);
            }
        },

        _getBookingCreateDialog() {
            if (!this._pBookingCreateDialog) {
                this._pBookingCreateDialog = Fragment.load({
                    id: this.getView().getId(),
                    name: "project2.travelserviceclient.view.fragments.CreateBooking",
                    controller: this
                }).then((oDialog) => {
                    this._oBookingCreateDialog = oDialog;
                    this.getView().addDependent(oDialog);
                    return oDialog;
                }).catch((oError) => {
                    this._pBookingCreateDialog = null;
                    throw oError;
                });
            }

            return this._pBookingCreateDialog;
        },

        _getBookingEditDialog() {
            if (!this._pBookingEditDialog) {
                this._pBookingEditDialog = Fragment.load({
                    id: this.getView().getId(),
                    name: "project2.travelserviceclient.view.fragments.EditBooking",
                    controller: this
                }).then((oDialog) => {
                    this._oBookingEditDialog = oDialog;
                    this.getView().addDependent(oDialog);
                    return oDialog;
                }).catch((oError) => {
                    this._pBookingEditDialog = null;
                    throw oError;
                });
            }

            return this._pBookingEditDialog;
        },

        _getEmptyBookingForm() {
            return {
                bookingNo: "",
                passenger: "",
                serviceType: "Flight",
                provider: "",
                amount: "",
                currency: "EUR",
                status: "Reserved"
            };
        },

        _resetBookingForm() {
            this.getView().getModel("bookingForm").setData(this._getEmptyBookingForm());
        },

        _getValidatedBookingData() {
            const oForm = this.getView().getModel("bookingForm").getData();
            const sBookingNo = oForm.bookingNo.trim();
            const sPassenger = oForm.passenger.trim();
            const sServiceType = oForm.serviceType;
            const sProvider = oForm.provider.trim();
            const sAmount = oForm.amount.trim();
            const nAmount = Number(sAmount);
            const sCurrency = oForm.currency.trim().toUpperCase();
            const sStatus = oForm.status;
            const oTravelContext = this.byId("pageDetail").getBindingContext();

            if (!oTravelContext) {
                MessageBox.error("No Travel is loaded to attach this Booking to.");
                return null;
            }
            if (!sBookingNo || sBookingNo.length > 15) {
                MessageBox.error("Enter a Booking number of 1 to 15 characters.");
                return null;
            }
            if (!sPassenger || sPassenger.length > 100) {
                MessageBox.error("Enter a passenger name of 1 to 100 characters.");
                return null;
            }
            if (["Flight", "Hotel", "Rail"].indexOf(sServiceType) === -1) {
                MessageBox.error("Select a valid service type.");
                return null;
            }
            if (sProvider.length > 100) {
                MessageBox.error("Provider must be 100 characters or fewer.");
                return null;
            }
            if (!sAmount || !Number.isFinite(nAmount) || nAmount < 0) {
                MessageBox.error("Enter a valid, non-negative Booking amount.");
                return null;
            }
            if (!/^[A-Z]{3}$/.test(sCurrency)) {
                MessageBox.error("Enter a three-letter currency code, such as EUR.");
                return null;
            }
            if (["Reserved", "Cancelled"].indexOf(sStatus) === -1) {
                MessageBox.error("Select a valid Booking status.");
                return null;
            }

            return {
                bookingNo: sBookingNo,
                travel_ID: oTravelContext.getProperty("ID"),
                passenger: sPassenger,
                serviceType: sServiceType,
                provider: sProvider,
                amount: nAmount.toFixed(2),
                currency: sCurrency,
                status: sStatus
            };
        },

        _refreshDetailBinding() {
            const oBinding = this.byId("pageDetail").getElementBinding();
            if (oBinding) {
                oBinding.refresh();
            }
        },

        async _deleteTravel() {
            if (this._isWriteBlocked()) {
                return;
            }

            const oContext = this.byId("pageDetail").getBindingContext();
            if (!oContext) {
                MessageBox.error("No Travel is loaded to delete.");
                return;
            }

            const oPage = this.byId("pageDetail");
            this._bWriting = true;
            oPage.setBusy(true);
            try {
                await oContext.delete("$direct");
                MessageToast.show("Travel deleted");
                this.getOwnerComponent().getRouter().navTo("RouteMain");
            } catch (oError) {
                MessageBox.error("Could not delete the Travel. It may have related Bookings. " + oError.message);
            } finally {
                this._bWriting = false;
                oPage.setBusy(false);
            }
        }
    });
});