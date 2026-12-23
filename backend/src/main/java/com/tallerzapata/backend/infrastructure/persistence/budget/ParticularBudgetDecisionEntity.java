package com.tallerzapata.backend.infrastructure.persistence.budget;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "presupuesto_particular_decisiones")
public class ParticularBudgetDecisionEntity {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @Column(name = "presupuesto_id", nullable = false) private Long budgetId;
    @Column(name = "caso_id", nullable = false) private Long caseId;
    @Column(name = "presupuesto_version", nullable = false) private Integer budgetVersion;
    @Column(name = "decision_codigo", nullable = false) private String decisionCode;
    @Column(name = "tipo_aceptacion_codigo") private String acceptanceTypeCode;
    @Column(name = "incluye_iva") private Boolean includesVat;
    @Column(name = "importe_acordado") private BigDecimal agreedAmount;
    @Column(name = "estado_cobro_codigo") private String collectionStatusCode;
    @Column(name = "observacion") private String observation;
    @Column(name = "decidido_at", nullable = false) private LocalDateTime decidedAt;
    @Column(name = "decidido_por", nullable = false) private Long decidedBy;
    @Column(name = "idempotency_key", nullable = false) private String idempotencyKey;

    public Long getId() { return id; }
    public Long getBudgetId() { return budgetId; }
    public void setBudgetId(Long budgetId) { this.budgetId = budgetId; }
    public Long getCaseId() { return caseId; }
    public void setCaseId(Long caseId) { this.caseId = caseId; }
    public Integer getBudgetVersion() { return budgetVersion; }
    public void setBudgetVersion(Integer budgetVersion) { this.budgetVersion = budgetVersion; }
    public String getDecisionCode() { return decisionCode; }
    public void setDecisionCode(String decisionCode) { this.decisionCode = decisionCode; }
    public String getAcceptanceTypeCode() { return acceptanceTypeCode; }
    public void setAcceptanceTypeCode(String acceptanceTypeCode) { this.acceptanceTypeCode = acceptanceTypeCode; }
    public Boolean getIncludesVat() { return includesVat; }
    public void setIncludesVat(Boolean includesVat) { this.includesVat = includesVat; }
    public BigDecimal getAgreedAmount() { return agreedAmount; }
    public void setAgreedAmount(BigDecimal agreedAmount) { this.agreedAmount = agreedAmount; }
    public String getCollectionStatusCode() { return collectionStatusCode; }
    public void setCollectionStatusCode(String collectionStatusCode) { this.collectionStatusCode = collectionStatusCode; }
    public String getObservation() { return observation; }
    public void setObservation(String observation) { this.observation = observation; }
    public LocalDateTime getDecidedAt() { return decidedAt; }
    public void setDecidedAt(LocalDateTime decidedAt) { this.decidedAt = decidedAt; }
    public Long getDecidedBy() { return decidedBy; }
    public void setDecidedBy(Long decidedBy) { this.decidedBy = decidedBy; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public void setIdempotencyKey(String idempotencyKey) { this.idempotencyKey = idempotencyKey; }
}
