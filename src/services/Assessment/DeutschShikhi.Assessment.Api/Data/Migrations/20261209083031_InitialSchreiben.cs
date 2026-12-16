using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DeutschShikhi.Assessment.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class InitialSchreiben : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "schreiben_submission",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    TaskId = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    Answer = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: false),
                    Status = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                    FeedbackJson = table.Column<string>(type: "jsonb", nullable: true),
                    Problems = table.Column<string[]>(type: "text[]", nullable: false),
                    Fixes = table.Column<string[]>(type: "text[]", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    CompletedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_schreiben_submission", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_schreiben_submission_Status_CreatedAt",
                table: "schreiben_submission",
                columns: new[] { "Status", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_schreiben_submission_UserId_CreatedAt",
                table: "schreiben_submission",
                columns: new[] { "UserId", "CreatedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "schreiben_submission");
        }
    }
}
