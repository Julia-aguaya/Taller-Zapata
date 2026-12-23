package com.tallerzapata.backend.api.budget;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record ParticularBudgetDecisionResponse(
        Long id,
        Integer budgetVersion,
        String decisionCode,
        String acceptanceTypeCode,
        Boolean includesVat,
        BigDecimal agreedAmount,
        String collectionStatusCode,
        String observation,
        LocalDateTime decidedAt,
        Long decidedBy
) {}
