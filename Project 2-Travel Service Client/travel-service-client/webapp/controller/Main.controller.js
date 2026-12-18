sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/core/Fragment",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/model/json/JSONModel",
    "sap/ui/model/Sorter"
], (Controller, Fragment, MessageBox, MessageToast, Filter, FilterOperator, JSONModel, Sorter) => {
    "use strict";

    return Controller.extend("project2.travelserviceclient.controller.Main", {
        onInit() {
            this._sSearch = "";
            this._sStatus = "All";
            this.getView().setModel(new JSONModel(this._getEmptyTravelForm()), "form");
            const oRoute = this.getOwnerComponent().getRouter().getRoute("RouteMain");
            oRoute.attachPatternMatched(this.onRouteMatched, this);
        },

        onRouteMatched() {
            const oBinding = this.byId("travelList").getBinding("items");
            if (!this._bInitialSortApplied) {
                this._bInitialSortApplied = true;
                this._applySort(this.byId("sortFilter").getSelectedKey() || "PriceAsc");
                return;
            }
            oBinding.refresh();
        },

        onTravelPress(oEvent) {
            const oContext = oEvent.getSource().getBindingContext();
            const sTravelID = oContext.getProperty("ID");

            const oRouter = this.getOwnerComponent().getRouter();
            oRouter.navTo("RouteDetail", {
                ID: sTravelID
            });

        },

        async onCreateTravel() {
            this._resetCreateForm();
            try {
                const oDialog = await this._getCreateDialog();
                oDialog.open();
            } catch (oError) {
                MessageBox.error("Could not open the Travel form: " + oError.message);
            }
        },

        onCancelCreate() {
            if (this._bCreatingTravel) {
                return;
            }

            this._resetCreateForm();
            this._oCreateDialog.close();
        },

        async onSubmitCreate() {
            if (this._bCreatingTravel) {
                return;
            }

            const oTravelData = this._getValidatedTravelData();
            if (!oTravelData) {
                return;
            }

            const oDialog = this._oCreateDialog;
            const oModel = this.getView().getModel();
            let oBinding;
            let oNewContext;
            this._bCreatingTravel = true;
            oDialog.setBusy(true);

            const onCreateCompleted = async (oEvent) => {
                if (oEvent.getParameter("context") !== oNewContext) {
                    return;
                }

                oBinding.detachCreateCompleted(onCreateCompleted);
                try {
                    if (oEvent.getParameter("success")) {
                        await oNewContext.created();
                        this._clearOverviewFilters();
                        this.byId("travelList").getBinding("items").refresh();
                        this._resetCreateForm();
                        oDialog.close();
                        MessageToast.show("Travel created");
                    } else {
                        await oNewContext.delete("$direct");
                        MessageBox.error("The service rejected the Travel. Check the values and try again.");
                    }
                } catch (oError) {
                    MessageBox.error("Could not create the Travel: " + oError.message);
                } finally {
                    oBinding.destroy();
                    this._bCreatingTravel = false;
                    oDialog.setBusy(false);
                }
            };

            try {
                oBinding = oModel.bindList("/Travels", null, null, null, {
                    $$updateGroupId: "$direct"
                });
                oBinding.attachCreateCompleted(onCreateCompleted);
                oNewContext = oBinding.create(oTravelData, true);
            } catch (oError) {
                if (oBinding) {
                    oBinding.detachCreateCompleted(onCreateCompleted);
                    oBinding.destroy();
                }
                this._bCreatingTravel = false;
                oDialog.setBusy(false);
                MessageBox.error("Could not create the Travel: " + oError.message);
            }
        },

        _getCreateDialog() {
            if (!this._pCreateDialog) {
                this._pCreateDialog = Fragment.load({
                    id: this.getView().getId(),
                    name: "project2.travelserviceclient.view.fragments.CreateTravel",
                    controller: this
                }).then((oDialog) => {
                    this._oCreateDialog = oDialog;
                    this.getView().addDependent(oDialog);
                    return oDialog;
                }).catch((oError) => {
                    this._pCreateDialog = null;
                    throw oError;
                });
            }

            return this._pCreateDialog;
        },

        _getEmptyTravelForm() {
            return {
                travelNumber: "",
                description: "",
                destination: "",
                startDate: "",
                endDate: "",
                totalPrice: "",
                currency: "EUR",
                status: "Open",
                customer_ID: "",
                agency_ID: ""
            };
        },

        _resetCreateForm() {
            this.getView().getModel("form").setData(this._getEmptyTravelForm());
        },

        _getValidatedTravelData() {
            const oForm = this.getView().getModel("form").getData();
            const sTravelNumber = oForm.travelNumber.trim();
            const sDescription = oForm.description.trim();
            const sDestination = oForm.destination.trim();
            const sStartDate = oForm.startDate.trim();
            const sEndDate = oForm.endDate.trim();
            const sPrice = oForm.totalPrice.trim();
            const nPrice = Number(sPrice);
            const sCurrency = oForm.currency.trim().toUpperCase();
            const sStatus = this.byId("travelStatusSelect").getSelectedKey();
            const oStartDatePicker = this.byId("startDatePicker");
            const oEndDatePicker = this.byId("endDatePicker");
            const isValidDate = (sValue, oDatePicker) => {
                const oDate = new Date(sValue + "T00:00:00.000Z");
                return /^\d{4}-\d{2}-\d{2}$/.test(sValue) &&
                    Number.isFinite(oDate.getTime()) &&
                    oDate.toISOString().slice(0, 10) === sValue &&
                    Boolean(oDatePicker.getDateValue());
            };

            if (!sTravelNumber || sTravelNumber.length > 15) {
                MessageBox.error("Enter a Travel number of 1 to 15 characters.");
                return null;
            }
            if (!sDescription || sDescription.length > 160) {
                MessageBox.error("Enter a description of 1 to 160 characters.");
                return null;
            }
            if (!sDestination || sDestination.length > 90) {
                MessageBox.error("Enter a destination of 1 to 90 characters.");
                return null;
            }
            if (!isValidDate(sStartDate, oStartDatePicker) || !isValidDate(sEndDate, oEndDatePicker)) {
                MessageBox.error("Enter valid start and end dates.");
                return null;
            }
            if (sEndDate < sStartDate) {
                MessageBox.error("The end date must be on or after the start date.");
                return null;
            }
            if (!sPrice || !Number.isFinite(nPrice) || nPrice < 0) {
                MessageBox.error("Enter a valid, non-negative total price.");
                return null;
            }
            if (!/^[A-Z]{3}$/.test(sCurrency)) {
                MessageBox.error("Enter a three-letter currency code, such as EUR.");
                return null;
            }
            if (["Open", "Confirmed", "Cancelled"].indexOf(sStatus) === -1) {
                MessageBox.error("Select a valid Travel status.");
                return null;
            }

            const oTravelData = {
                travelNumber: sTravelNumber,
                description: sDescription,
                destination: sDestination,
                startDate: sStartDate,
                endDate: sEndDate,
                totalPrice: nPrice.toFixed(2),
                currency: sCurrency,
                status: sStatus
            };
            const sCustomerID = this.byId("customerSelect").getSelectedKey();
            const sAgencyID = this.byId("agencySelect").getSelectedKey();
            if (sCustomerID) {
                oTravelData.customer_ID = sCustomerID;
            }
            if (sAgencyID) {
                oTravelData.agency_ID = sAgencyID;
            }

            return oTravelData;
        },

        _clearOverviewFilters() {
            this._sSearch = "";
            this._sStatus = "All";
            this.byId("searchField").setValue("");
            this.byId("statusFilter").setSelectedKey("All");
            this._applyFilters();
        },

        onSearch(oEvent) {
            this._sSearch = oEvent.getParameter("newValue") || "";
            this._applyFilters();
        },

        onFilterStatus(oEvent) {
            this._sStatus = oEvent.getSource().getSelectedKey();
            this._applyFilters();
        },

        onSort(oEvent) {
            this._applySort(oEvent.getSource().getSelectedKey());
        },

        _applySort(sSortKey) {
            const mSorters = {
                PriceAsc: { path: "totalPrice", descending: false },
                PriceDesc: { path: "totalPrice", descending: true },
                DateAsc: { path: "startDate", descending: false },
                DateDesc: { path: "startDate", descending: true }
            };
            const oSort = mSorters[sSortKey];
            if (!oSort) {
                throw new Error("Unsupported sort option: " + sSortKey);
            }

            this.byId("travelList").getBinding("items").sort(new Sorter(oSort.path, oSort.descending));
        },

        _applyFilters() {
            const aFilters = [];
            if (this._sSearch) {
                aFilters.push(new Filter("destination", FilterOperator.Contains, this._sSearch));
            }
            if (this._sStatus && this._sStatus !== "All") {
                aFilters.push(new Filter("status", FilterOperator.EQ, this._sStatus));
            }

            const oBinding = this.byId("travelList").getBinding("items");
            oBinding.filter(aFilters.length ? [new Filter({
                filters: aFilters,
                and: true
            })] : []);
        }
    });
});