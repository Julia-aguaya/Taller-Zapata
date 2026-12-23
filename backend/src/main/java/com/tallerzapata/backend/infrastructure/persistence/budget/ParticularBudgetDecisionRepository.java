package com.tallerzapata.backend.infrastructure.persistence.budget;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface ParticularBudgetDecisionRepository extends JpaRepository<ParticularBudgetDecisionEntity, Long> {
    Optional<ParticularBudgetDecisionEntity> findByBudgetIdAndBudgetVersion(Long budgetId, Integer budgetVersion);
    Optional<ParticularBudgetDecisionEntity> findByCaseIdAndIdempotencyKey(Long caseId, String idempotencyKey);
}
