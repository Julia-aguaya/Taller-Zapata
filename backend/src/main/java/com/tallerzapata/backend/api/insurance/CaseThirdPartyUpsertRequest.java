package com.tallerzapata.backend.api.insurance;

import java.math.BigDecimal;

public record CaseThirdPartyUpsertRequest(
        Long thirdPartyCompanyId,
        String claimReference,
        String thirdPartyClaimNumber,
        String documentationStatusCode,
        Boolean documentationAccepted,
        String partsProvisionModeCode,
        BigDecimal minimumLaborAmount,
        BigDecimal minimumPartsAmount,
        BigDecimal bestQuotationSubtotal,
        BigDecimal finalPartsTotal,
        BigDecimal amountToBillCompany,
        BigDecimal finalAmountForWorkshop
) {
    public CaseThirdPartyUpsertRequest(Long thirdPartyCompanyId, String claimReference, String documentationStatusCode,
                                       Boolean documentationAccepted, String partsProvisionModeCode, BigDecimal minimumLaborAmount,
                                       BigDecimal minimumPartsAmount, BigDecimal bestQuotationSubtotal, BigDecimal finalPartsTotal,
                                       BigDecimal amountToBillCompany, BigDecimal finalAmountForWorkshop) {
        this(thirdPartyCompanyId, claimReference, null, documentationStatusCode, documentationAccepted, partsProvisionModeCode,
                minimumLaborAmount, minimumPartsAmount, bestQuotationSubtotal, finalPartsTotal, amountToBillCompany, finalAmountForWorkshop);
    }
}
