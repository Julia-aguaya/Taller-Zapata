package com.tallerzapata.backend.api.budget;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

public record ParticularBudgetDecisionRequest(
        @NotNull Integer expectedBudgetVersion,
        @NotBlank String decisionCode,
        String acceptanceTypeCode,
        Boolean includesVat,
        BigDecimal agreedAmount,
        String observation
) {}
